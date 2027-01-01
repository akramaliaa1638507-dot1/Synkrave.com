import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { and, eq, gt, lt } from "drizzle-orm";
import { Router, type Request } from "express";
import { z } from "zod/v4";
import { db, passkeyChallenges, passkeys, publicUserColumns, sessions, users } from "../db";
import { isKnownOrigin } from "../lib/allowedOrigins";
import { HttpError, asyncHandler, isUniqueViolation, parseBody } from "../lib/http";
import { verifyPassword } from "../lib/password";
import { createSession } from "../lib/sessions";
import { getAuth, requireAuth } from "../middleware/auth";
import { authIpLimiter } from "../middleware/rateLimit";
import { requestMeta, sendAuthResponse } from "./auth";

/**
 * Passkeys (WebAuthn) on top of Synkrave's own sessions. Website and native app.
 * The library checks the signatures; this file keeps the challenges (single use, 5 minutes), ties
 * each key to one account and starts an ordinary session.
 *
 * Passkeys are removed when a password is reset and when a Google link takes an account over,
 * so a key added by somebody else does not survive the owner getting the account back.
 */

const RP_NAME = "Synkrave";
const CHALLENGE_MS = 5 * 60 * 1000;
const MAX_PASSKEYS = 10;
const RECENT_SIGN_IN_MS = 10 * 60 * 1000;

/**
 * Where a ceremony may come from. A browser sends Origin. The native app sends none: it must say
 * it is native, its keys belong to synkrave.com, and the signed origin must be one of ours (iOS
 * uses the https address; Android "android:apk-key-hash:..." from PASSKEY_ANDROID_ORIGINS).
 */
function relyingParty(req: Request): { origin: string | string[]; rpID: string } {
  const origin = req.get("origin");
  if (!origin && req.get("x-synkrave-client") === "native") {
    const android = (process.env.PASSKEY_ANDROID_ORIGINS ?? "").split(",").map((value) => value.trim());
    return {
      origin: ["https://synkrave.com", "https://www.synkrave.com", ...android.filter((value) => value.startsWith("android:apk-key-hash:"))],
      rpID: "synkrave.com",
    };
  }
  if (!origin || !isKnownOrigin(origin)) {
    throw new HttpError(400, "passkey_unavailable", "Passkeys work on Synkrave's own website and app only.");
  }
  const host = new URL(origin).hostname;
  // www.synkrave.com and synkrave.com share their keys.
  return { origin, rpID: host === "www.synkrave.com" ? "synkrave.com" : host };
}

async function saveChallenge(challenge: string, userId: string | null): Promise<string> {
  await db.delete(passkeyChallenges).where(lt(passkeyChallenges.expiresAt, new Date()));
  const [row] = await db
    .insert(passkeyChallenges)
    .values({ challenge, userId, expiresAt: new Date(Date.now() + CHALLENGE_MS) })
    .returning({ id: passkeyChallenges.id });
  return row.id;
}

/** Reads and deletes in one statement, so a challenge can be answered once. */
async function takeChallenge(id: string): Promise<{ challenge: string; userId: string | null }> {
  const [row] = await db
    .delete(passkeyChallenges)
    .where(and(eq(passkeyChallenges.id, id), gt(passkeyChallenges.expiresAt, new Date())))
    .returning();
  if (row === undefined) throw new HttpError(400, "passkey_expired", "That took too long. Please try again.");
  return row;
}

const answerSchema = z.strictObject({
  challengeId: z.uuid(),
  response: z.looseObject({ id: z.string().min(1).max(1400) }),
});
const optionsSchema = z.strictObject({ password: z.string().max(128).optional() });
const idSchema = z.strictObject({ id: z.uuid() });

const failed = () => new HttpError(401, "passkey_failed", "That passkey was not accepted.");

const router = Router();

router.post(
  "/auth/passkey/login/options",
  authIpLimiter,
  asyncHandler(async (req, res) => {
    const { rpID } = relyingParty(req);
    // No list of keys: the device offers the ones it has, and no account can be probed by email.
    const options = await generateAuthenticationOptions({ rpID, userVerification: "required" });
    res.json({ challengeId: await saveChallenge(options.challenge, null), options });
  }),
);

router.post(
  "/auth/passkey/login/verify",
  authIpLimiter,
  asyncHandler(async (req, res) => {
    const { origin, rpID } = relyingParty(req);
    const input = parseBody(answerSchema, req.body);
    const { challenge } = await takeChallenge(input.challengeId);

    const [key] = await db.select().from(passkeys).where(eq(passkeys.credentialId, input.response.id)).limit(1);
    if (key === undefined) throw failed();

    let counter: number;
    try {
      const result = await verifyAuthenticationResponse({
        response: input.response as unknown as Parameters<typeof verifyAuthenticationResponse>[0]["response"],
        expectedChallenge: challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: true,
        credential: { id: key.credentialId, publicKey: new Uint8Array(Buffer.from(key.publicKey, "base64url")), counter: key.counter },
      });
      if (!result.verified) throw failed();
      counter = result.authenticationInfo.newCounter;
    } catch {
      throw failed();
    }

    const [account] = await db
      .select({ ...publicUserColumns, disabledAt: users.disabledAt })
      .from(users)
      .where(eq(users.id, key.userId))
      .limit(1);
    if (account === undefined || account.disabledAt !== null) throw failed();
    const { disabledAt: _disabledAt, ...user } = account;

    await db.update(passkeys).set({ counter, lastUsedAt: new Date() }).where(eq(passkeys.id, key.id));
    await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
    await sendAuthResponse(req, res, 200, user, await createSession(user.id, requestMeta(req)));
  }),
);

router.post(
  "/auth/passkey/register/options",
  requireAuth,
  authIpLimiter,
  asyncHandler(async (req, res) => {
    const { user, sessionId } = getAuth(req);
    const { rpID } = relyingParty(req);
    const { password } = parseBody(optionsSchema, req.body ?? {});

    // A borrowed, signed-in browser must not be able to add a key that keeps working afterwards:
    // either the password, or a sign-in (Google counts) from the last few minutes.
    const [account] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, user.id)).limit(1);
    const [session] = await db.select({ createdAt: sessions.createdAt }).from(sessions).where(eq(sessions.id, sessionId)).limit(1);
    const justSignedIn = session !== undefined && session.createdAt.getTime() > Date.now() - RECENT_SIGN_IN_MS;
    const passwordOk = Boolean(password && account?.passwordHash && (await verifyPassword(password, account.passwordHash)));
    if (!justSignedIn && !passwordOk) {
      throw new HttpError(
        403,
        "password_required",
        password
          ? "That password is not correct. Or log out, sign in again, and add the passkey within 10 minutes."
          : "Enter your password. If you use Google, log out, sign in again, and add the passkey within 10 minutes.",
      );
    }

    const existing: Array<{ credentialId: string }> = await db
      .select({ credentialId: passkeys.credentialId })
      .from(passkeys)
      .where(eq(passkeys.userId, user.id));
    if (existing.length >= MAX_PASSKEYS) throw new HttpError(409, "passkey_limit", "Remove a passkey before adding another.");

    const options = await generateRegistrationOptions({
      rpName: RP_NAME,
      rpID,
      userID: new TextEncoder().encode(user.id),
      userName: user.email,
      attestationType: "none",
      excludeCredentials: existing.map((key: { credentialId: string }) => ({ id: key.credentialId })),
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    res.json({ challengeId: await saveChallenge(options.challenge, user.id), options });
  }),
);

router.post(
  "/auth/passkey/register/verify",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user } = getAuth(req);
    const { origin, rpID } = relyingParty(req);
    const input = parseBody(answerSchema, req.body);
    const stored = await takeChallenge(input.challengeId);
    if (stored.userId !== user.id) throw failed();

    let info;
    try {
      const result = await verifyRegistrationResponse({
        response: input.response as unknown as Parameters<typeof verifyRegistrationResponse>[0]["response"],
        expectedChallenge: stored.challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: true,
      });
      info = result.verified ? result.registrationInfo : undefined;
    } catch {
      info = undefined;
    }
    if (!info) throw failed();

    try {
      await db.insert(passkeys).values({
        userId: user.id,
        credentialId: info.credential.id,
        publicKey: Buffer.from(info.credential.publicKey).toString("base64url"),
        counter: info.credential.counter,
        synced: info.credentialBackedUp,
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new HttpError(409, "passkey_exists", "This passkey is already added.");
      throw error;
    }
    res.status(201).json({ success: true });
  }),
);

router.get(
  "/auth/passkeys",
  requireAuth,
  asyncHandler(async (req, res) => {
    const rows = await db
      .select({ id: passkeys.id, synced: passkeys.synced, createdAt: passkeys.createdAt, lastUsedAt: passkeys.lastUsedAt })
      .from(passkeys)
      .where(eq(passkeys.userId, getAuth(req).user.id))
      .orderBy(passkeys.createdAt);
    res.json({ passkeys: rows });
  }),
);

router.delete(
  "/auth/passkeys/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idSchema, req.params);
    const removed = await db
      .delete(passkeys)
      .where(and(eq(passkeys.id, id), eq(passkeys.userId, getAuth(req).user.id)))
      .returning({ id: passkeys.id });
    if (removed.length === 0) throw new HttpError(404, "not_found", "Passkey not found.");
    res.status(204).end();
  }),
);

export default router;
