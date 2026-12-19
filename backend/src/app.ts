import "./lib/instrument";
import express, { json } from "express";
import cors from "cors";
import router from "./routes";
import { errorHandler, notFoundHandler } from "./lib/http";
import { corsAllowsOrigin, isKnownOrigin, warnIfLocalhostTrusted } from "./lib/allowedOrigins";
import { AUTH_LIMITED_PATHS, authEmailLimiter, authIpLimiter } from "./middleware/rateLimit";
import { requestId } from "./middleware/requestId";
import { apiSecurityHeaders } from "./middleware/securityHeaders";
import { requireAuth } from "./middleware/auth";
import { assertKindGenerationReady } from "./lib/kind-tools";
import { inngestHandler } from "./lib/inngest/serve";
import { READ_IMAGES_BODY_LIMIT } from "./routes/readImages";
import { TRANSCRIBE_BODY_LIMIT } from "./routes/transcribe";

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

warnIfLocalhostTrusted();

const app = express();

app.disable("x-powered-by");

/**
 * Behind Vercel the connecting address is a proxy, and the real client is in X-Forwarded-For.
 * Without this, req.ip is the proxy for everyone: login records and rate limits would treat all
 * users as one. The number is how many proxies to trust counting from this server. 1 is right
 * for a direct Vercel deployment. The live site sits behind a second Vercel project that
 * rewrites /api to this one, so check the recorded session IP (the ip_address column of the
 * sessions table) after the first sign-in on a preview and raise TRUST_PROXY_HOPS if it shows a
 * proxy address instead of yours. Never use "true": that trusts anything a caller puts in the
 * header, and lets anyone dodge a rate limit by inventing addresses.
 */
const trustProxyRaw = process.env.TRUST_PROXY_HOPS?.trim();
const trustProxyHops = trustProxyRaw ? Number(trustProxyRaw) : Number.NaN;
app.set("trust proxy", Number.isInteger(trustProxyHops) && trustProxyHops >= 0 ? trustProxyHops : 1);

app.use(requestId);
app.use("/api", apiSecurityHeaders);

/**
 * CORS
 *
 * Browsers send an `Origin` header like `https://synkrave.com` (never with a trailing slash).
 * If it isn't echoed back in Access-Control-Allow-Origin, the browser hides the response and
 * fetch() throws, which the app reports as "Couldn't reach the server". That failure also
 * happens on the preflight (OPTIONS) request before the real one, so a wrong origin here shows
 * up in the app as endless retrying or loading.
 *
 * The rules (which origins count, what happens with no env set) live in lib/allowedOrigins.ts,
 * because the browser cookie sign-in check in middleware/auth.ts uses the same list.
 *
 * Credentials (cookies) are allowed ONLY for origins on the strict known list, never for the
 * reflect-any-origin fallback. A web app on another origin, such as the Next.js site, must call
 * with `credentials: "include"` for the browser to send the session cookie. When the web app
 * calls /api on its own address (a rewrite to this backend), the request is same-origin and none
 * of this applies.
 *
 * Allowed request headers are reflected from the preflight, so X-Synkrave-Client and
 * Authorization pass without being listed here.
 */
app.use(
  cors((req, callback) => {
    const origin = req.header("Origin");
    callback(null, {
      origin: corsAllowsOrigin(origin),
      credentials: origin !== undefined && isKnownOrigin(origin),
      maxAge: 86400,
      // Lets the web app read the request id (to show in an error) and how long to wait after a 429.
      exposedHeaders: ["X-Request-Id", "Retry-After"],
    });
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
/**
 * Compressed request bodies are refused (inflate: false) everywhere except /api/inngest.
 * CVE-2026-111181 (published 22 Oct 2026): in body-parser 2.0.0 up to 2.3.x (and 1.20.8 and earlier),
 * one gzip request with extra bytes after the compressed data crashes the whole process, and it works
 * before any sign-in check. Fixed in body-parser 2.4.0. Express 5 uses body-parser 2.x, and
 * backend/package.json "overrides" makes sure 2.4.0 or newer is installed. Our own clients and Lemon
 * Squeezy send plain JSON, so refusing compression costs nothing and closes the hole even if the lock
 * file is behind. Inngest is left as it was, because I could not confirm how its servers send bodies.
 * It relies on the patched body-parser. When body-parser is at 2.4.0 or newer everywhere,
 * inflate: false can stay: it is still the safer setting.
 */
app.use((req, res, next) => {
  if (req.path === "/api/webhooks/lemonsqueezy") {
    express.raw({ type: "application/json", inflate: false })(req, res, next);
    return;
  }
  // Inngest sends function state with each call, up to 4 MB. The default 100 kb limit would make
  // those calls fail with 413.
  if (req.path === "/api/inngest" || req.path.startsWith("/api/inngest/")) {
    json({ limit: "4mb" })(req, res, next);
    return;
  }
  // Photo reading carries up to three small pictures as base64. Only this exact path gets the
  // larger limit. Every other route keeps the default 100 kb. Vercel itself refuses bodies above
  // 4.5 MB, so this stays under that. The person must be signed in BEFORE the large body is read
  // (requireAuth does not look at the body), so a stranger cannot make the server read and parse
  // 3.5 MB per request. The route checks the session again, which is one cheap lookup.
  if (req.path === "/api/generate/read-images") {
    requireAuth(req, res, (error?: unknown) => {
      if (error !== undefined) {
        next(error);
        return;
      }
      json({ limit: READ_IMAGES_BODY_LIMIT, inflate: false })(req, res, next);
    });
    return;
  }
  // Voice typing carries a short recording as base64. Same rule as above: signed in first, then the larger body.
  if (req.path === "/api/voice/transcribe") {
    requireAuth(req, res, (error?: unknown) => {
      if (error !== undefined) {
        next(error);
        return;
      }
      json({ limit: TRANSCRIBE_BODY_LIMIT, inflate: false })(req, res, next);
    });
    return;
  }
  json({ inflate: false })(req, res, next);
});

// Rate limits for sign-in and password reset. Mounted after the body is parsed, because the
// per-email limit reads the email from the body. See middleware/rateLimit.ts for the limits.
app.use([...AUTH_LIMITED_PATHS], authIpLimiter, authEmailLimiter);

// Inngest calls this to run async jobs (lib/inngest). It is signed by Inngest, not session-authenticated,
// so it sits before the main router and needs no origin or cookie checks.
app.use("/api/inngest", inngestHandler);

app.use("/api", router);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
