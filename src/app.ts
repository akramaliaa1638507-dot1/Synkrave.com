import cors from "cors";
import express from "express";
import { getEnv } from "./config/env";
import { errorHandler, notFoundHandler } from "./lib/http";
import routes from "./routes";

/**
 * Browser origin check for CORS.
 * - Requests without an Origin header (native apps, curl, server to server) are not browsers,
 *   so CORS does not apply to them. They are protected by the Bearer token instead.
 * - In production only origins listed in CORS_ORIGINS are allowed.
 * - Outside production, localhost is also allowed.
 * If the environment is invalid the origin is refused, never allowed.
 */
function isAllowedOrigin(origin: string): boolean {
  try {
    const env = getEnv();
    if (env.corsOrigins.includes(origin)) {
      return true;
    }
    if (env.NODE_ENV !== "production") {
      return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    }
    return false;
  } catch {
    return false;
  }
}

const app = express();

app.disable("x-powered-by");
// Vercel and most hosts put one proxy in front of the app. This makes req.ip the real client address.
app.set("trust proxy", 1);

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  if (process.env["NODE_ENV"] === "production") {
    res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
  }
  next();
});

app.use(
  cors({
    origin(origin, callback) {
      if (origin === undefined) {
        callback(null, true);
        return;
      }
      callback(null, isAllowedOrigin(origin));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 600,
  }),
);

app.use(express.json({ limit: "100kb" }));

app.use("/api", routes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
