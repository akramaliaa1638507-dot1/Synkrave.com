import express, { json } from "express";
import cors from "cors";
import router from "./routes";
import { errorHandler, notFoundHandler } from "./lib/http";
import { getEnv } from "./config/env";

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
app.use(json());

app.use("/api", router);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
