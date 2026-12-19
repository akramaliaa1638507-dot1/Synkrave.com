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
  /**
   * Secret that protects saved GitHub / Bitbucket access tokens (src/lib/secret-box.ts).
   * At least 32 random characters, different from every other secret. Without it, connecting
   * a Git account is refused in production. Changing it later makes saved tokens unreadable,
   * so people would have to reconnect.
   */
  GIT_TOKEN_SECRET: string | undefined;
  /** Anthropic API key. Required for any Claude API calls (src/lib/anthropic.ts). */
  ANTHROPIC_API_KEY: string | undefined;
  /** OpenAI API key, used only for voice typing on phones whose own speech service fails (routes/transcribe.ts). Off when unset. */
  OPENAI_API_KEY: string | undefined;
  /**
   * Lemon Squeezy config. All optional until the store application is approved — see
   * src/routes/billing.ts, which returns "billing_not_configured" (503) for any tier
   * whose variant id is unset instead of building a broken checkout link.
   *
   * Every paid tier (starter, pro, elite, enterprise) is sold through self-serve checkout
   * and has its own pair of variant ids below.
   */
  LEMONSQUEEZY_STORE_SUBDOMAIN: string | undefined;
  LEMONSQUEEZY_STARTER_MONTHLY_VARIANT_ID: string | undefined;
  LEMONSQUEEZY_STARTER_YEARLY_VARIANT_ID: string | undefined;
  LEMONSQUEEZY_PRO_MONTHLY_VARIANT_ID: string | undefined;
  LEMONSQUEEZY_PRO_YEARLY_VARIANT_ID: string | undefined;
  LEMONSQUEEZY_ELITE_MONTHLY_VARIANT_ID: string | undefined;
  LEMONSQUEEZY_ELITE_YEARLY_VARIANT_ID: string | undefined;
  LEMONSQUEEZY_ENTERPRISE_MONTHLY_VARIANT_ID: string | undefined;
  LEMONSQUEEZY_ENTERPRISE_YEARLY_VARIANT_ID: string | undefined;
  /** Signing secret for the Lemon Squeezy webhook (Settings > Webhooks in their dashboard). */
  LEMONSQUEEZY_WEBHOOK_SECRET: string | undefined;
  /**
   * Shared secret for scheduled jobs (src/routes/cron.ts). When a project environment variable
   * with this exact name exists, Vercel Cron sends it as "Authorization: Bearer <secret>" to the
   * paths in vercel.json "crons". At least 32 random characters. Without it, /api/cron/* answers
   * 503 and nothing runs.
   */
  CRON_SECRET: string | undefined;
}

const MIN_OTP_SECRET_LENGTH = 32;
const MIN_GIT_TOKEN_SECRET_LENGTH = 32;
const MIN_CRON_SECRET_LENGTH = 32;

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

  const gitSecretRaw = process.env.GIT_TOKEN_SECRET?.trim() || undefined;
  let gitTokenSecret = gitSecretRaw;
  if (gitSecretRaw !== undefined && gitSecretRaw.length < MIN_GIT_TOKEN_SECRET_LENGTH) {
    console.warn(`GIT_TOKEN_SECRET is shorter than ${MIN_GIT_TOKEN_SECRET_LENGTH} characters and was ignored.`);
    gitTokenSecret = undefined;
  }

  const cronSecretRaw = process.env.CRON_SECRET?.trim() || undefined;
  let cronSecret = cronSecretRaw;
  if (cronSecretRaw !== undefined && cronSecretRaw.length < MIN_CRON_SECRET_LENGTH) {
    console.warn(`CRON_SECRET is shorter than ${MIN_CRON_SECRET_LENGTH} characters and was ignored.`);
    cronSecret = undefined;
  }

  cached = {
    SESSION_TTL_DAYS: sessionTtlDays,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID?.trim() || undefined,
    CORS_ORIGIN: process.env.CORS_ORIGIN?.trim() || undefined,
    FRONTEND_URL: process.env.FRONTEND_URL?.trim() || undefined,
    RESEND_API_KEY: process.env.RESEND_API_KEY?.trim() || undefined,
    EMAIL_FROM: process.env.EMAIL_FROM?.trim() || undefined,
    OTP_SECRET: otpSecret,
    GIT_TOKEN_SECRET: gitTokenSecret,
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY?.trim() || undefined,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY?.trim() || undefined,
    LEMONSQUEEZY_STORE_SUBDOMAIN: process.env.LEMONSQUEEZY_STORE_SUBDOMAIN?.trim() || undefined,
    LEMONSQUEEZY_STARTER_MONTHLY_VARIANT_ID: process.env.LEMONSQUEEZY_STARTER_MONTHLY_VARIANT_ID?.trim() || undefined,
    LEMONSQUEEZY_STARTER_YEARLY_VARIANT_ID: process.env.LEMONSQUEEZY_STARTER_YEARLY_VARIANT_ID?.trim() || undefined,
    LEMONSQUEEZY_PRO_MONTHLY_VARIANT_ID: process.env.LEMONSQUEEZY_PRO_MONTHLY_VARIANT_ID?.trim() || undefined,
    LEMONSQUEEZY_PRO_YEARLY_VARIANT_ID: process.env.LEMONSQUEEZY_PRO_YEARLY_VARIANT_ID?.trim() || undefined,
    LEMONSQUEEZY_ELITE_MONTHLY_VARIANT_ID: process.env.LEMONSQUEEZY_ELITE_MONTHLY_VARIANT_ID?.trim() || undefined,
    LEMONSQUEEZY_ELITE_YEARLY_VARIANT_ID: process.env.LEMONSQUEEZY_ELITE_YEARLY_VARIANT_ID?.trim() || undefined,
    LEMONSQUEEZY_ENTERPRISE_MONTHLY_VARIANT_ID: process.env.LEMONSQUEEZY_ENTERPRISE_MONTHLY_VARIANT_ID?.trim() || undefined,
    LEMONSQUEEZY_ENTERPRISE_YEARLY_VARIANT_ID: process.env.LEMONSQUEEZY_ENTERPRISE_YEARLY_VARIANT_ID?.trim() || undefined,
    LEMONSQUEEZY_WEBHOOK_SECRET: process.env.LEMONSQUEEZY_WEBHOOK_SECRET?.trim() || undefined,
    CRON_SECRET: cronSecret,
  };

  return cached;
}
