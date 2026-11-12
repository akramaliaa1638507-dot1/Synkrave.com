import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { ENV, getEnv } from "../config/env";
import { HttpError } from "./http";

/**
 * One-time codes for password reset.
 *
 * Codes come from the OS CSPRNG (randomInt is uniform, no modulo bias). Only an HMAC of the
 * code is stored, keyed with OTP_SECRET and bound to the user id, so a leaked table is not
 * enough to recover a code. Six digits is a small space on its own; the real protection is
 * the attempt cap and the short lifetime enforced in src/routes/passwordReset.ts.
 */

export const OTP_LENGTH = 6;
export const OTP_TTL_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;
export const OTP_MAX_REQUESTS_PER_HOUR = 5;

/** Only ever used outside production, so local development works without extra setup. */
const DEV_FALLBACK_SECRET = "synkrave-dev-only-otp-secret-never-use-in-production";

function secret(): string {
  const configured = getEnv().OTP_SECRET;
  if (configured !== undefined) {
    return configured;
  }
  if (ENV.isProd) {
    throw new HttpError(
      503,
      "password_reset_unavailable",
      "Password reset is temporarily unavailable. Please contact support.",
    );
  }
  return DEV_FALLBACK_SECRET;
}

/** Throws a 503 in production when OTP_SECRET is missing. Call it before touching the database. */
export function assertOtpConfigured(): void {
  secret();
}

export function generateOtp(): string {
  return randomInt(0, 10 ** OTP_LENGTH)
    .toString()
    .padStart(OTP_LENGTH, "0");
}

export function hashOtp(userId: string, code: string): string {
  return createHmac("sha256", secret()).update(`${userId}:${code}`).digest("hex");
}

/** Constant-time comparison. Never throws on malformed stored values. */
export function otpMatches(userId: string, code: string, storedHash: string): boolean {
  const expected = Buffer.from(hashOtp(userId, code), "hex");
  const actual = Buffer.from(storedHash, "hex");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
