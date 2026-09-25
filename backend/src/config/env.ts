export const ENV = {
  isDev: process.env.NODE_ENV !== "production",
  isProd: process.env.NODE_ENV === "production",
};

export interface AppEnv {
  SESSION_TTL_DAYS: number;
  GOOGLE_CLIENT_ID: string | undefined;
  CORS_ORIGIN: string | undefined;
  /** Public address of the web app, e.g. https://synkrave.com. Added to the allowed CORS origins. */
  FRONTEND_URL: string | undefined;
  /** Resend API key. Password-reset emails cannot be sent in production without it. */
  RESEND_API_KEY: string | undefined;
  /** Sender shown on outgoing email, e.g. "Synkrave <no-reply@synkrave.com>". The domain must be verified in Resend. */
  EMAIL_FROM: string | undefined;
  /** Secret used to HMAC one-time codes before they are stored. At least 32 characters. */
  OTP_SECRET: string | undefined;
  /** Anthropic API key. Required for any Claude API calls (src/lib/anthropic.ts). */
  ANTHROPIC_API_KEY: string | undefined;
}

const MIN_OTP_SECRET_LENGTH = 32;

let cached: AppEnv | undefined;

/** Lazily read and cache process.env into typed, defaulted config. */
export function getEnv(): AppEnv {
  if (cached) return cached;

  const ttlRaw = Number(process.env.SESSION_TTL_DAYS);
  const sessionTtlDays = Number.isFinite(ttlRaw) && ttlRaw > 0 ? ttlRaw : 30;

  const otpSecretRaw = process.env.OTP_SECRET?.trim() || undefined;
  let otpSecret = otpSecretRaw;
  if (otpSecretRaw !== undefined && otpSecretRaw.length < MIN_OTP_SECRET_LENGTH) {
    console.warn(`OTP_SECRET is shorter than ${MIN_OTP_SECRET_LENGTH} characters and was ignored.`);
    otpSecret = undefined;
  }

  cached = {
    SESSION_TTL_DAYS: sessionTtlDays,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID?.trim() || undefined,
    CORS_ORIGIN: process.env.CORS_ORIGIN?.trim() || undefined,
    FRONTEND_URL: process.env.FRONTEND_URL?.trim() || undefined,
    RESEND_API_KEY: process.env.RESEND_API_KEY?.trim() || undefined,
    EMAIL_FROM: process.env.EMAIL_FROM?.trim() || undefined,
    OTP_SECRET: otpSecret,
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY?.trim() || undefined,
  };

  return cached;
}
