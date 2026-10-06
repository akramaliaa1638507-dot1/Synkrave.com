import express, { json } from "express";
import cors from "cors";
import router from "./routes";
import { errorHandler, notFoundHandler } from "./lib/http";
import { getEnv } from "./config/env";
import { assertKindGenerationReady } from "./lib/kind-tools";

/**
 * Build all three category tools once at startup. A schema, prompt or registry mismatch is
 * logged loudly here and also fails `npm run check:kinds`, which is what should block a deploy.
 * It deliberately does not throw: this module is the whole API, and a typo in one prompt must
 * not take down auth and billing. Kind runs that hit the same problem fail on their own and
 * refund the user (routes/generate.ts).
 */
try {
  assertKindGenerationReady();
} catch (error) {
  console.error("[kind-generation] NOT READY. Category blueprints will fail until this is fixed.", error);
}

const app = express();

/**
 * CORS
 *
 * Browsers send an `Origin` header like `https://synkrave.com` (never with a trailing slash).
 * If it isn't echoed back in Access-Control-Allow-Origin, the browser hides the response and
 * fetch() throws, which the app reports as "Couldn't reach the server".
 *
 * - FRONTEND_URL and CORS_ORIGIN both unset -> reflect any origin (this API uses Bearer tokens, no cookies).
 * - Either set (CORS_ORIGIN may be a comma list) -> those origins, normalised (trailing slash / case
 *   ignored), plus the production site, this team's preview deployments and localhost.
 *   "*" in CORS_ORIGIN also means any origin.
 * - No Origin header (native app, curl, server-to-server) is always allowed.
 */
const PRODUCTION_ORIGINS = ["https://synkrave.com", "https://www.synkrave.com"];
const PREVIEW_ORIGIN = /^https:\/\/synkrave-[a-z0-9-]+-akinvestglobaltradex786818-creators-projects\.vercel\.app$/;
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const normalizeOrigin = (origin: string): string => origin.trim().replace(/\/+$/, "").toLowerCase();

const env = getEnv();
const configuredOrigins = [env.FRONTEND_URL, env.CORS_ORIGIN]
  .filter((value): value is string => Boolean(value))
  .join(",")
  .split(",")
  .map(normalizeOrigin)
  .filter(Boolean);

const reflectAnyOrigin = configuredOrigins.length === 0 || configuredOrigins.includes("*");
const allowedOrigins = new Set([...PRODUCTION_ORIGINS, ...configuredOrigins]);

app.use(
  cors({
    origin(origin, callback) {
      if (origin === undefined || reflectAnyOrigin) {
        callback(null, true);
        return;
      }
      const normalized = normalizeOrigin(origin);
      callback(
        null,
        allowedOrigins.has(normalized) || PREVIEW_ORIGIN.test(normalized) || LOCAL_ORIGIN.test(normalized),
      );
    },
    credentials: false,
    maxAge: 86400,
  }),
);

/**
 * Body parsing — one exception before the general JSON parser.
 *
 * POST /api/webhooks/lemonsqueezy needs the exact raw request bytes to verify Lemon
 * Squeezy's HMAC-SHA256 signature (routes/webhooks.ts). Re-serializing an already
 * JSON.parse()'d body is not guaranteed to reproduce byte-identical output (key order,
 * number formatting), so signature verification against a re-serialized body would be
 * unreliable — it could pass by coincidence on simple payloads and silently fail on
 * others. This must run before json() and must be checked by exact path, not prefix,
 * so no other /api route is affected.
 */
app.use((req, res, next) => {
  if (req.path === "/api/webhooks/lemonsqueezy") {
    express.raw({ type: "application/json" })(req, res, next);
    return;
  }
  json()(req, res, next);
});

app.use("/api", router);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
