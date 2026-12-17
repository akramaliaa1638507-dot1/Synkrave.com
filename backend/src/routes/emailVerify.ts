import { and, desc, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { db, passwordResetOtps, users } from "../db";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { assertMailConfigured, buildEmailVerificationEmail, sendEmail } from "../lib/mailer";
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
import { getAuth, requireAuth } from "../middleware/auth";

/**
 * Email confirmation for a signed-in account (review R2-2).
 *
 *   POST /api/auth/verify-email/send              -> 200 { verified }
 *   POST /api/auth/verify-email        { code }   -> 204
 *
 * Codes live in the password reset table (one active code per account, same limits). The hash is made
 * from "verify:<user id>", so a code of one kind never works for the other.
 */
const codeSchema = z.strictObject({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code."),
});
const subject = (userId: string) => `verify:${userId}`;

const router = Router();

router.post(
  "/auth/verify-email/send",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const [account] = await db
      .select({ email: users.email, emailVerifiedAt: users.emailVerifiedAt })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    if (account === undefined || account.emailVerifiedAt !== null) {
      res.status(200).json({ verified: account !== undefined });
      return;
    }
    assertOtpConfigured();
    assertMailConfigured();

    const recent = await db
      .select({ ageSeconds: sql<string>`extract(epoch from (now() - ${passwordResetOtps.createdAt}))` })
      .from(passwordResetOtps)
      .where(and(eq(passwordResetOtps.userId, user.id), gt(passwordResetOtps.createdAt, sql`now() - interval '1 hour'`)))
      .orderBy(desc(passwordResetOtps.createdAt));
    const newest = recent.length > 0 ? Number(recent[0].ageSeconds) : Number.POSITIVE_INFINITY;
    if (recent.length >= OTP_MAX_REQUESTS_PER_HOUR || newest < OTP_RESEND_COOLDOWN_SECONDS) {
      throw new HttpError(429, "too_many_codes", "A code was sent recently. Check your email, or try again later.");
    }

    await db
      .update(passwordResetOtps)
      .set({ consumedAt: sql`now()` })
      .where(and(eq(passwordResetOtps.userId, user.id), isNull(passwordResetOtps.consumedAt)));

    const code = generateOtp();
    await db.insert(passwordResetOtps).values({
      userId: user.id,
      codeHash: hashOtp(subject(user.id), code),
      expiresAt: sql`now() + make_interval(mins => ${OTP_TTL_MINUTES}::int)`,
    });
    await sendEmail({ to: account.email, ...buildEmailVerificationEmail(code, OTP_TTL_MINUTES) });
    res.status(200).json({ verified: false });
  }),
);

router.post(
  "/auth/verify-email",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const { code } = parseBody(codeSchema, req.body);
    assertOtpConfigured();

    // Count the guess in the same statement that finds the code, so parallel guesses cannot pass the cap.
    const [active] = await db
      .update(passwordResetOtps)
      .set({ attempts: sql`${passwordResetOtps.attempts} + 1` })
      .where(
        and(
          eq(passwordResetOtps.userId, user.id),
          isNull(passwordResetOtps.consumedAt),
          gt(passwordResetOtps.expiresAt, sql`now()`),
          lt(passwordResetOtps.attempts, OTP_MAX_ATTEMPTS),
        ),
      )
      .returning({ id: passwordResetOtps.id, codeHash: passwordResetOtps.codeHash });

    if (active === undefined || !otpMatches(subject(user.id), code, active.codeHash)) {
      throw new HttpError(400, "invalid_or_expired_code", "That code is incorrect or has expired.");
    }

    await db
      .update(passwordResetOtps)
      .set({ consumedAt: sql`now()` })
      .where(eq(passwordResetOtps.id, active.id));
    await db
      .update(users)
      .set({ emailVerifiedAt: sql`now()` })
      .where(eq(users.id, user.id));
    res.status(204).end();
  }),
);

export default router;
