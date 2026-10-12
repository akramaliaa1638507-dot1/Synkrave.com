import express, { json } from "express";
import cors from "cors";
import router from "./routes";
import { errorHandler, notFoundHandler } from "./lib/http";
import { corsAllowsOrigin } from "./lib/allowedOrigins";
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
 * The rules (which origins count, what happens with no env set) live in lib/allowedOrigins.ts,
 * because the browser cookie sign-in check in middleware/auth.ts uses the same list.
 *
 * `credentials` stays false on purpose: the web app calls /api on its own address (Vercel
 * rewrites it to this backend), so cookies never travel cross-origin and no other site can
 * read a signed-in response.
 */
app.use(
  cors({
    origin(origin, callback) {
      callback(null, corsAllowsOrigin(origin));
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
