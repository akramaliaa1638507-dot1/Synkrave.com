import { db, emailInputSchema, insertUserSchema, publicUserColumns, subscriptions, users, webhookEvents, type PublicUser } from "../db";
import { and, eq, isNull, lte, or, sql } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { getEnv } from "../config/env";
import { toPublicPlan } from "../config/plans";
import { isEntitled } from "../lib/billing-sync";
import { HttpError, asyncHandler, isUniqueViolation, parseBody } from "../lib/http";
import { hashPassword, needsRehash, validatePasswordPolicy, verifyAgainstDummy, verifyPassword } from "../lib/password";
import { createSession, revokeAllSessions, revokeSession, type CreatedSession } from "../lib/sessions";
import { computeCreditLevel } from "../lib/creditLevel";
import { planGoogleLink } from "../lib/google-link";
import { clearSessionCookie, setSessionCookie, wantsCookieSession } from "../lib/sessionCookie";
import { getTokenBalance } from "../lib/tokenWallet";
import { getAuth, requireAuth } from "../middleware/auth";

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

const displayNameSchema = z.string().trim().min(1).max(100);

const registerSchema = z.strictObject({
  email: emailInputSchema,
  password: z.string().min(1).max(128),
  displayName: displayNameSchema.optional(),
});

const loginSchema = z.strictObject({
  email: emailInputSchema,
  password: z.string().min(1).max(128),
});

const googleLoginSchema = z.strictObject({
  token: z.string().min(10),
});

/** Confirmation required to permanently delete the signed-in account. */
const deleteAccountSchema = z.strictObject({
  password: z.string().min(1).max(128).optional(),
});

interface GoogleTokenInfo {
  sub: string;
  email?: string;
  email_verified?: string | boolean;
  aud: string;
  iss: string;
  name?: string;
  picture?: string;
}

function invalidCredentials(): HttpError {
  return new HttpError(401, "invalid_credentials", "Invalid email or password.");
}

function accountLocked(res: Response, until: Date | null): HttpError {
  const seconds = until === null ? LOCK_MINUTES * 60 : Math.max(1, Math.ceil((until.getTime() - Date.now()) / 1000));
  res.setHeader("Retry-After", String(seconds));
  return new HttpError(429, "account_locked", "Too many failed attempts. Try again later.");
}

/**
 * The Google profile photo from the verified ID token, or null when Google sent none or sent
 * something unusable. Only https links up to 2048 characters are accepted (the same rule the
 * users table enforces), so a malformed value can never make the sign-in fail.
 */
function googleAvatarUrl(info: GoogleTokenInfo): string | null {
  const picture = info.picture?.trim();
  if (picture === undefined || picture === "") {
    return null;
  }
  if (!picture.startsWith("https://") || picture.length > 2048) {
    return null;
  }
  return picture;
}

function requestMeta(req: Request): { userAgent: string | null; ipAddress: string | null } {
  return { userAgent: req.get("user-agent") ?? null, ipAddress: req.ip ?? null };
}

/**
 * The user as the client sees it. Paid plans also carry `credits`: what is left in the wallet,
 * the plan's monthly allowance, and a `level` the app uses to decide what to show:
 *   "ok"         plenty left, nothing to show
 *   "low"        10% or less of the monthly allowance left, the app shows a warning
 *   "exhausted"  nothing left, the app shows the Upgrade button again
 * The server decides the level so the client never has to guess. Free accounts have no
 * wallet (one lifetime blueprint), so `credits` is null for them.
 */
async function serializeUser(user: PublicUser) {
  const plan = toPublicPlan(user.tier);
  if (plan.limit.kind !== "monthly") {
    return { ...user, plan, credits: null };
  }
  const remaining = await getTokenBalance(user.id);
  const allotment = plan.limit.runs;
  const level = computeCreditLevel(remaining, allotment);
  const rows: Array<{ status: Parameters<typeof isEntitled>[0]; endsAt: Date | null }> = await db
    .select({ status: subscriptions.status, endsAt: subscriptions.endsAt })
    .from(subscriptions)
    .where(eq(subscriptions.userId, user.id));
  const live = rows.filter((row) => isEntitled(row.status, row.endsAt));
  const ending = live.length > 0 && live.every((row) => row.status === "cancelled" && row.endsAt !== null);
  const endsAt = ending ? new Date(Math.max(...live.map((row) => row.endsAt!.getTime()))).toISOString() : null;
  return { ...user, plan, credits: { remaining, allotment, level }, endsAt };
}

/**
 * Sends the result of a sign-in. The web app (X-Synkrave-Client: web) gets the session as an
 * HttpOnly cookie and the token is left out of the body, so no script on the page can ever see
 * it. Native apps get the token in the body as before.
 */
async function sendAuthResponse(req: Request, res: Response, status: number, user: PublicUser, session: CreatedSession): Promise<void> {
  const cookieMode = wantsCookieSession(req);
  if (cookieMode) {
    setSessionCookie(req, res, session.token, session.expiresAt);
  }
  res.setHeader("Cache-Control", "no-store");
  res.status(status).json({
    ...(cookieMode ? {} : { token: session.token }),
    expiresAt: session.expiresAt.toISOString(),
    user: await serializeUser(user),
  });
}

/**
 * Verifies a Google ID token by asking Google directly, rather than pulling in a JWKS
 * library. Fine for this volume of traffic; revisit if auth becomes a hot path.
 */
async function verifyGoogleIdToken(idToken: string): Promise<GoogleTokenInfo> {
  const response = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);

  if (!response.ok) {
    throw new HttpError(401, "invalid_google_token", "Google rejected this sign-in token.");
  }

  const info = (await response.json()) as GoogleTokenInfo;

  const expectedAudiences = (getEnv().GOOGLE_CLIENT_ID ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  if (expectedAudiences.length === 0) {
    throw new HttpError(500, "google_not_configured", "Google sign-in is not configured on the server.");
  }

  if (!expectedAudiences.includes(info.aud)) {
    throw new HttpError(401, "invalid_google_token", "This sign-in token was issued for a different app.");
  }

  if (info.iss !== "accounts.google.com" && info.iss !== "https://accounts.google.com") {
    throw new HttpError(401, "invalid_google_token", "This sign-in token has an unexpected issuer.");
  }

  if (!info.email || (info.email_verified !== true && info.email_verified !== "true")) {
    throw new HttpError(401, "google_email_unverified", "Your Google account's email isn't verified.");
  }

  return info;
}

const router = Router();

router.use("/auth", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

router.post(
  "/auth/register",
  asyncHandler(async (req, res) => {
    const input = parseBody(registerSchema, req.body);

    const policyMessage = validatePasswordPolicy(input.password, {
      email: input.email,
      displayName: input.displayName,
    });
    if (policyMessage !== null) {
      throw new HttpError(400, "weak_password", policyMessage);
    }

    const passwordHash = await hashPassword(input.password);

    let created: PublicUser | undefined;
    try {
      const values = insertUserSchema.parse({
        email: input.email,
        displayName: input.displayName ?? null,
        passwordHash,
      });
      [created] = await db.insert(users).values(values).returning(publicUserColumns);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new HttpError(409, "email_taken", "An account with this email already exists.");
      }
      throw error;
    }

    if (created === undefined) {
      throw new Error("User insert returned no row");
    }

    const session = await createSession(created.id, requestMeta(req));
    await sendAuthResponse(req, res, 201, created, session);
  }),
);

router.post(
  "/auth/login",
  asyncHandler(async (req, res) => {
    const { email, password } = parseBody(loginSchema, req.body);

    const [account] = await db
      .select({
        ...publicUserColumns,
        passwordHash: users.passwordHash,
        lockedUntil: users.lockedUntil,
        disabledAt: users.disabledAt,
      })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (account === undefined) {
      await verifyAgainstDummy(password);
      throw invalidCredentials();
    }

    const { passwordHash, lockedUntil, disabledAt, ...user } = account;

    if (passwordHash === null || disabledAt !== null) {
      await verifyAgainstDummy(password);
      throw invalidCredentials();
    }

    if (lockedUntil !== null && lockedUntil.getTime() > Date.now()) {
      throw accountLocked(res, lockedUntil);
    }

    const nextAttempts = sql`case when ${users.lockedUntil} is not null and ${users.lockedUntil} <= now() then 1 else ${users.failedLoginAttempts} + 1 end`;

    const [claimed] = await db
      .update(users)
      .set({
        failedLoginAttempts: nextAttempts,
        lockedUntil: sql`case when (${nextAttempts}) >= ${MAX_FAILED_ATTEMPTS}::int then now() + make_interval(mins => ${LOCK_MINUTES}::int) else null end`,
      })
      .where(and(eq(users.id, user.id), or(isNull(users.lockedUntil), lte(users.lockedUntil, sql`now()`))))
      .returning({ id: users.id });

    if (claimed === undefined) {
      throw accountLocked(res, null);
    }

    const valid = await verifyPassword(password, passwordHash);
    if (!valid) {
      throw invalidCredentials();
    }

    const upgradedHash = needsRehash(passwordHash) ? await hashPassword(password) : undefined;

    await db
      .update(users)
      .set({
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
        ...(upgradedHash !== undefined ? { passwordHash: upgradedHash } : {}),
      })
      .where(eq(users.id, user.id));

    const session = await createSession(user.id, requestMeta(req));
    await sendAuthResponse(req, res, 200, user, session);
  }),
);

router.post(
  "/auth/google",
  asyncHandler(async (req, res) => {
    const { token } = parseBody(googleLoginSchema, req.body);
    const info = await verifyGoogleIdToken(token);
    const email = info.email!.toLowerCase().trim();

    // 1. Already linked to this Google identity.
    const [byGoogleSub] = await db
      .select({ ...publicUserColumns, disabledAt: users.disabledAt })
      .from(users)
      .where(eq(users.googleSub, info.sub))
      .limit(1);

    let account = byGoogleSub;

    if (account === undefined) {
      // 2. Existing password account with this email — link Google to it.
      const [byEmail] = await db
        .select({ ...publicUserColumns, disabledAt: users.disabledAt })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      if (byEmail !== undefined) {
        if (byEmail.disabledAt !== null) {
          throw invalidCredentials();
        }
        // Review R2-1: a password set by someone who never proved the email is removed, and their sessions end.
        const plan = planGoogleLink(byEmail);
        const [updated] = await db
          .update(users)
          .set({
            googleSub: info.sub,
            emailVerifiedAt: plan.emailVerifiedAt,
            ...(plan.clearPassword ? { passwordHash: null, failedLoginAttempts: 0, lockedUntil: null } : {}),
          })
          .where(eq(users.id, byEmail.id))
          .returning(publicUserColumns);
        if (plan.revokeSessions) await revokeAllSessions(byEmail.id);
        account = { ...updated, disabledAt: null };
      } else {
        // 3. Brand new account.
        let created: PublicUser | undefined;
        try {
          const values = insertUserSchema.parse({
            email,
            displayName: info.name ?? null,
            googleSub: info.sub,
          });
          [created] = await db.insert(users).values(values).returning(publicUserColumns);
        } catch (error) {
          if (isUniqueViolation(error)) {
            throw new HttpError(409, "email_taken", "An account with this email already exists.");
          }
          throw error;
        }
        if (created === undefined) {
          throw new Error("User insert returned no row");
        }
        await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, created.id));
        account = { ...created, disabledAt: null, emailVerifiedAt: new Date() };
      }
    }

    if (account.disabledAt !== null) {
      throw invalidCredentials();
    }

    const { disabledAt: _disabledAt, ...storedUser } = account;

    // Keep the profile photo in step with the Google account on every Google sign-in. If Google
    // sent no usable photo, whatever is already stored stays as it is.
    const avatarUrl = googleAvatarUrl(info) ?? storedUser.avatarUrl;
    const user: PublicUser = { ...storedUser, avatarUrl };

    await db.update(users).set({ lastLoginAt: new Date(), avatarUrl }).where(eq(users.id, user.id));

    const session = await createSession(user.id, requestMeta(req));
    await sendAuthResponse(req, res, 200, user, session);
  }),
);

router.post(
  "/auth/logout",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { sessionId } = getAuth(req);
    await revokeSession(sessionId);
    clearSessionCookie(req, res);
    res.status(204).end();
  }),
);

router.post(
  "/auth/logout-all",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user } = getAuth(req);
    await revokeAllSessions(user.id);
    clearSessionCookie(req, res);
    res.status(204).end();
  }),
);

router.get(
  "/auth/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user } = getAuth(req);
    res.setHeader("Cache-Control", "no-store");
    res.json({ user: await serializeUser(user) });
  }),
);

/**
 * Permanently deletes the signed-in account.
 *
 * Paid plans block deletion: an account on any tier other than "free" cannot be deleted,
 * because deleting the row here does NOT cancel the Paddle subscription — the
 * customer would keep being charged for an account that no longer exists. The person must
 * cancel the subscription first. A cancelled subscription keeps users.tier until the paid
 * period ends (webhooks.ts reverts it to "free" on subscription_expired), so deletion
 * becomes possible again at that point.
 *
 * If the account has a password credential, the correct password must be supplied to
 * confirm — a signed-in session alone isn't treated as sufficient proof for a destructive,
 * irreversible action. Google-only accounts (no password credential) skip this check,
 * since there is no Synkrave-held secret to re-verify.
 *
 * Deleting the users row cascades to sessions, generation_history,
 * generation_token_draws, subscriptions, token_grants and export_history (all ON DELETE
 * CASCADE), and sets feedback.user_id to null — see backend/src/db/schema/index.ts.
 * generation_token_draws.grant_id is ON DELETE CASCADE in the live database, so the
 * multi-table cascade from users cannot trip over a RESTRICT conflict.
 */
router.delete(
  "/auth/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user } = getAuth(req);
    const input = parseBody(deleteAccountSchema, req.body ?? {});

    if (user.tier !== "free") {
      throw new HttpError(
        409,
        "subscription_active",
        "Your paid plan is still active. Cancel your subscription first, then you can delete your account once the plan ends.",
      );
    }

    const [account] = await db
      .select({ email: users.email, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);

    if (account?.passwordHash) {
      if (!input.password) {
        throw new HttpError(400, "password_required", "Enter your password to confirm account deletion.");
      }
      const valid = await verifyPassword(input.password, account.passwordHash);
      if (!valid) {
        throw invalidCredentials();
      }
    }

    // Stored payment events carry the person's name and email and are not linked to the user row, so
    // nothing cascades to them. Empty the payload; the row stays so a redelivery is still recognised.
    await db.transaction(async (tx: any) => {
      await tx
        .update(webhookEvents)
        .set({ payload: {} })
        .where(
          or(
            sql`${webhookEvents.payload} #>> '{meta,custom_data,user_id}' = ${user.id}`,
            sql`lower(${webhookEvents.payload} #>> '{data,attributes,user_email}') = ${(account?.email ?? "").toLowerCase()}`,
          ),
        );
      await tx.delete(users).where(eq(users.id, user.id));
    });
    clearSessionCookie(req, res);
    res.status(204).end();
  }),
);

export default router;
