import { db, emailInputSchema, insertUserSchema, publicUserColumns, users, type PublicUser } from "@workspace/db";
import { and, eq, isNull, lte, or, sql } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { toPublicPlan } from "../config/plans";
import { HttpError, asyncHandler, isUniqueViolation, parseBody } from "../lib/http";
import {
  hashPassword,
  needsRehash,
  validatePasswordPolicy,
  verifyAgainstDummy,
  verifyPassword,
} from "../lib/password";
import { createSession, revokeAllSessions, revokeSession, type CreatedSession } from "../lib/sessions";
import { getAuth, requireAuth } from "../middleware/auth";

/**
 * Email and password authentication.
 *
 *   POST /api/auth/register     create an account and a session
 *   POST /api/auth/login        sign in
 *   POST /api/auth/logout       end the current session
 *   POST /api/auth/logout-all   end every session of the account
 *   GET  /api/auth/me           current user and plan
 *
 * Security properties:
 * - Bodies are strict: unknown keys (for example `role` or `tier`) are rejected, so a client
 *   can never set its own role or plan.
 * - New accounts are always role "user" and tier "free". Only backend code and the database
 *   change those.
 * - Login answers with one generic error for unknown email, wrong password, Google-only and
 *   disabled accounts, and spends the same hashing time in every case.
 * - Failed attempts are counted in the database before the password is checked, so parallel
 *   guesses cannot beat the limit. Five failures lock the account for 15 minutes.
 * - Tokens are returned once, in the response body, and only their hash is stored.
 *
 * Known limits, handled in later steps: no email verification yet, no password reset, and
 * IP-level rate limiting needs the platform firewall or a shared store, because in-memory
 * counters do not work across serverless instances.
 */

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

function invalidCredentials(): HttpError {
  return new HttpError(401, "invalid_credentials", "Invalid email or password.");
}

function accountLocked(res: Response, until: Date | null): HttpError {
  const seconds =
    until === null ? LOCK_MINUTES * 60 : Math.max(1, Math.ceil((until.getTime() - Date.now()) / 1000));
  res.setHeader("Retry-After", String(seconds));
  return new HttpError(429, "account_locked", "Too many failed attempts. Try again later.");
}

function requestMeta(req: Request): { userAgent: string | null; ipAddress: string | null } {
  return { userAgent: req.get("user-agent") ?? null, ipAddress: req.ip ?? null };
}

function serializeUser(user: PublicUser) {
  return { ...user, plan: toPublicPlan(user.tier) };
}

function sendAuthResponse(res: Response, status: number, user: PublicUser, session: CreatedSession): void {
  res.status(status).json({
    token: session.token,
    expiresAt: session.expiresAt.toISOString(),
    user: serializeUser(user),
  });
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

    // Hash before touching the database so a taken email and a new email take the same time.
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
    sendAuthResponse(res, 201, created, session);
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

    // Count this attempt first, atomically. An expired lock restarts the count at 1.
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
      // The account was locked by a parallel request after the check above.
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
    sendAuthResponse(res, 200, user, session);
  }),
);

router.post(
  "/auth/logout",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { sessionId } = getAuth(req);
    await revokeSession(sessionId);
    res.status(204).end();
  }),
);

router.post(
  "/auth/logout-all",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user } = getAuth(req);
    await revokeAllSessions(user.id);
    res.status(204).end();
  }),
);

router.get(
  "/auth/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user } = getAuth(req);
    res.json({ user: serializeUser(user) });
  }),
);

export default router;
