/**
 * Runs before every test file, before any application code is imported, so config that is read
 * once and cached (getEnv) sees these values.
 */
process.env.NODE_ENV = "test";
process.env.SESSION_TTL_DAYS = "30";

// Payment webhook: a known secret, and variant ids so subscription events map to tiers.
process.env.LEMONSQUEEZY_WEBHOOK_SECRET = "test-webhook-secret-0123456789abcdef";
process.env.LEMONSQUEEZY_STARTER_MONTHLY_VARIANT_ID = "1001";
process.env.LEMONSQUEEZY_STARTER_YEARLY_VARIANT_ID = "1002";
process.env.LEMONSQUEEZY_PRO_MONTHLY_VARIANT_ID = "2001";
process.env.LEMONSQUEEZY_PRO_YEARLY_VARIANT_ID = "2002";

// Origins: no CORS env here. Tests that need origin config set it themselves.
delete process.env.FRONTEND_URL;
delete process.env.CORS_ORIGIN;
delete process.env.SESSION_COOKIE_DOMAIN;
delete process.env.ALLOW_LOCALHOST_ORIGINS;

// Inngest: dev mode, so the SDK never asks for signing or event keys. Tests never send real events.
process.env.INNGEST_DEV = "1";
