import { db, emailInputSchema, passkeys, passwordResetOtps, sessions, users } from "../db";
import { and, desc, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod/v4";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { assertMailConfigured, buildPasswordResetEmail, sendEmail } from "../lib/mailer";
import {
  OTP_MAX_ATTEMPTS,
  OTP_MAX_REQUESTS_PER_HOUR,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_TTL_MINUTES,
  assertOtpConfigured,
  generateOtp,
  hashOtp,
  otpMatches,
} from "../lib/otp";
import { hashPassword, validatePasswordPolicy, verifyAgainstDummy } from "../lib/password";

/**
 * Password reset by emailed one-time code.
 *
 *   POST /api/auth/forgot-password   { email }                       -> 200 { message }
 *   POST /api/auth/reset-password    { email, code, newPassword }    -> 204
 *
 * Both routes are public. Design rules:
 *
 * - forgot-password answers the same way whether or not the email has an account, so it
 *   cannot be used to find out who is registered. Configuration problems (email or secret
 *   missing) are reported before any lookup, so they reveal nothing either.
 * - Requests are limited per account: one code per minute, five per hour.
 * - A code lives 10 minutes, works once, and allows 5 guesses. The guess counter is bumped
 *   in the same statement that finds the code, so parallel guesses cannot beat the cap.
 * - Every failure on reset-password returns the same error and spends the same hashing
 *   time, so the response does not reveal whether the account or the code was the problem.
 * - A successful reset revokes every session, clears the failed-login lock, and marks the
 *   email as verified (the person just proved they control it).
 *
 * Known gap: forgot-password does slightly more work when the account exists (it sends an
 * email), so a very precise timing measurement could still tell. Add per-IP rate limiting
 * at your edge (Vercel Firewall, Upstash) before launch to make that impractical.
 */

const GENERIC_FORGOT_MESSAGE = "If an account exists for that email, a 6-digit code is on its way.";

const forgotSchema = z.strictObject({
  email: emailInputSchema,
});

const resetSchema = z.strictObject({
  email: emailInputSchema,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code."),
  newPassword: z.string().min(1).max(128),
});

function invalidCode(): HttpError {
  return new HttpError(
    400,
    "invalid_or_expired_code",
    "That code is incorrect or has expired. Request a new one if the problem continues.",
  );
}

/** Spends one password-hash worth of time, then returns the error to throw. */
async function rejectReset(password: string): Promise<HttpError> {
  await verifyAgainstDummy(password);
  return invalidCode();
}

/**
 * Creates and emails a code for an existing account. Never throws: any failure is logged
 * without personal data and the caller still sends the generic response.
 */
async function issueCode(userId: string, email: string): Promise<void> {
  try {
    const recent = await db
      .select({
        ageSeconds: sql<string>`extract(epoch from (now() - ${passwordResetOtps.createdAt}))`,
      })
      .from(passwordResetOtps)
      .where(and(eq(passwordResetOtps.userId, userId), gt(passwordResetOtps.createdAt, sql`now() - interval '1 hour'`)))
      .orderBy(desc(passwordResetOtps.createdAt));

    const newestAgeSeconds = recent.length > 0 ? Number(recent[0].ageSeconds) : Number.POSITIVE_INFINITY;
    if (recent.length >= OTP_MAX_REQUESTS_PER_HOUR || newestAgeSeconds < OTP_RESEND_COOLDOWN_SECONDS) {
      return;
    }

    // Only one active code per account: retire any earlier one before issuing the next.
    await db
      .update(passwordResetOtps)
      .set({ consumedAt: sql`now()` })
      .where(and(eq(passwordResetOtps.userId, userId), isNull(passwordResetOtps.consumedAt)));

    const code = generateOtp();
    const [created] = await db
      .insert(passwordResetOtps)
      .values({
        userId,
        codeHash: hashOtp(userId, code),
        expiresAt: sql`now() + make_interval(mins => ${OTP_TTL_MINUTES}::int)`,
      })
      .returning({ id: passwordResetOtps.id });

    if (created === undefined) {
      throw new Error("Password reset insert returned no row");
    }

    try {
      await sendEmail({ to: email, ...buildPasswordResetEmail(code, OTP_TTL_MINUTES) });
    } catch (error) {
      // The person never received this code, so it must not stay usable.
      await db
        .update(passwordResetOtps)
        .set({ consumedAt: sql`now()` })
        .where(eq(passwordResetOtps.id, created.id));
      throw error;
    }

    try {
      await db
        .delete(passwordResetOtps)
        .where(and(eq(passwordResetOtps.userId, userId), lt(passwordResetOtps.createdAt, sql`now() - interval '1 day'`)));
    } catch {
      // Housekeeping only.
    }
  } catch (error) {
    // No message: database driver errors embed the failed SQL and its parameters.
    console.error("Password reset email was not sent", {
      name: error instanceof Error ? error.name : typeof error,
      code: typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : undefined,
    });
  }
}

const router = Router();

router.use("/auth/forgot-password", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

router.use("/auth/reset-password", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

router.post(
  "/auth/forgot-password",
  asyncHandler(async (req, res) => {
    const { email } = parseBody(forgotSchema, req.body);

    assertOtpConfigured();
    assertMailConfigured();

    const [account] = await db
      .select({ id: users.id, email: users.email, disabledAt: users.disabledAt })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (account !== undefined && account.disabledAt === null) {
      await issueCode(account.id, account.email);
    }

    res.status(200).json({ message: GENERIC_FORGOT_MESSAGE });
  }),
);

router.post(
  "/auth/reset-password",
  asyncHandler(async (req, res) => {
    const { email, code, newPassword } = parseBody(resetSchema, req.body);

    assertOtpConfigured();

    const policyMessage = validatePasswordPolicy(newPassword, { email });
    if (policyMessage !== null) {
      throw new HttpError(400, "weak_password", policyMessage);
    }

    const [account] = await db.select({ id: users.id, disabledAt: users.disabledAt }).from(users).where(eq(users.email, email)).limit(1);

    if (account === undefined || account.disabledAt !== null) {
      throw await rejectReset(newPassword);
    }

    // Count this guess first, in the same statement that finds the active code.
    const [active] = await db
      .update(passwordResetOtps)
      .set({ attempts: sql`${passwordResetOtps.attempts} + 1` })
      .where(
        and(
          eq(passwordResetOtps.userId, account.id),
          isNull(passwordResetOtps.consumedAt),
          gt(passwordResetOtps.expiresAt, sql`now()`),
          lt(passwordResetOtps.attempts, OTP_MAX_ATTEMPTS),
        ),
      )
      .returning({ id: passwordResetOtps.id, codeHash: passwordResetOtps.codeHash });

    if (active === undefined || !otpMatches(account.id, code, active.codeHash)) {
      throw await rejectReset(newPassword);
    }

    const passwordHash = await hashPassword(newPassword);

    // Single use: only one request can flip consumed_at from null.
    const [consumed] = await db
      .update(passwordResetOtps)
      .set({ consumedAt: sql`now()` })
      .where(and(eq(passwordResetOtps.id, active.id), isNull(passwordResetOtps.consumedAt)))
      .returning({ id: passwordResetOtps.id });

    if (consumed === undefined) {
      throw await rejectReset(newPassword);
    }

    // Sign out every device first. If a later step fails, nothing weaker than before remains:
    // the worst case is a signed-out user who has to request a fresh code.
    // A passkey added by whoever got in must not outlive the reset.
    await db.delete(passkeys).where(eq(passkeys.userId, account.id));

    await db
      .update(sessions)
      .set({ revokedAt: sql`now()` })
      .where(and(eq(sessions.userId, account.id), isNull(sessions.revokedAt)));

    await db
      .update(users)
      .set({
        passwordHash,
        failedLoginAttempts: 0,
        lockedUntil: null,
        emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, now())`,
      })
      .where(eq(users.id, account.id));

    res.status(204).end();
  }),
);

export default router;
