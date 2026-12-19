import type { Request, RequestHandler } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { HttpError } from "../lib/http";

/**
 * Rate limiting for sign-in and generation.
 *
 * IMPORTANT LIMIT OF THIS DESIGN: the counters live in the memory of one running function
 * instance. On Vercel several instances can run at once and each starts with empty counters, so
 * these limits slow down abuse but do not give an exact global cap. They are a first layer.
 * The strong layer is the Vercel Firewall rate-limit rules (see "Your steps"), which count across
 * all instances. A shared store would need Redis or a database table, which this project has
 * decided against for now.
 *
 * Responses use the normal error shape (429 rate_limited) plus a Retry-After header, so the
 * apps handle them like any other API error.
 *
 * Limits can be tuned without a code change:
 *   AUTH_IP_LIMIT        sign-in requests per IP per 15 minutes, default 100
 *   AUTH_EMAIL_LIMIT     sign-in requests per email per 15 minutes, default 10
 *   GENERATE_LIMIT       generations per signed-in user per 5 minutes, default 12
 *   GENERATE_STATUS_LIMIT  generation status polls per signed-in user per 5 minutes, default 300
 *   READ_IMAGES_LIMIT    photo reads per signed-in user per hour, default 8 (each one costs money)
 *   EDIT_PREVIEW_LIMIT   edit previews per signed-in user per 10 minutes, default 10 (each one costs money,
 *                        and a rejected preview is not charged to the person)
 *   EDIT_ESTIMATE_LIMIT  edit estimates per signed-in user per 5 minutes, default 120 (no model call)
 *   PROVIDER_ACTION_LIMIT  connect, push and deploy requests per signed-in user per 10 minutes, default 30
 *                        (each one calls GitHub, Bitbucket or Vercel from our server)
 *   PROVIDER_STATUS_LIMIT  deploy status checks per signed-in user per 5 minutes, default 300
 *   RATE_LIMIT_DISABLED  "true" switches all of it off (emergency use)
 * Under test (NODE_ENV=test) limiting is off unless RATE_LIMIT_IN_TESTS=true.
 */

const WINDOW_AUTH_MS = 15 * 60 * 1000;
const WINDOW_GENERATE_MS = 5 * 60 * 1000;
const WINDOW_READ_IMAGES_MS = 60 * 60 * 1000;
const WINDOW_EDIT_PREVIEW_MS = 10 * 60 * 1000;

function intFromEnv(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function limitingOff(): boolean {
  if (process.env.RATE_LIMIT_DISABLED?.trim().toLowerCase() === "true") return true;
  return process.env.NODE_ENV === "test" && process.env.RATE_LIMIT_IN_TESTS !== "true";
}

export interface LimiterOptions {
  name: string;
  windowMs: number;
  /** A number, or a function so the value can follow the environment at request time. */
  limit: number | (() => number);
  key: (req: Request) => string;
  /** Only requests for which this returns true are counted. Default: all. */
  appliesTo?: (req: Request) => boolean;
}

/** Exported so tests can mount a limiter on a small app of their own. */
export function buildLimiter(options: LimiterOptions): RequestHandler {
  return rateLimit({
    windowMs: options.windowMs,
    limit: typeof options.limit === "function" ? () => (options.limit as () => number)() : options.limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    // Our own validation of proxy settings is in app.ts (trust proxy), so the library's
    // runtime warnings about it are switched off to keep logs quiet.
    validate: false,
    skip: (req) => limitingOff() || (options.appliesTo !== undefined && !options.appliesTo(req)),
    keyGenerator: (req) => `${options.name}:${options.key(req)}`,
    handler: (req, res, next) => {
      const info = (req as Request & { rateLimit?: { resetTime?: Date } }).rateLimit;
      const seconds =
        info?.resetTime !== undefined
          ? Math.max(1, Math.ceil((info.resetTime.getTime() - Date.now()) / 1000))
          : Math.ceil(options.windowMs / 1000);
      res.setHeader("Retry-After", String(seconds));
      next(new HttpError(429, "rate_limited", "Too many requests. Please wait a moment and try again."));
    },
  });
}

const ipKey = (req: Request): string => ipKeyGenerator(req.ip ?? "unknown");

/** The email in the request body, trimmed and lower-cased, or undefined when there is none. */
function emailKey(req: Request): string | undefined {
  const email = (req.body as { email?: unknown } | undefined)?.email;
  if (typeof email !== "string") return undefined;
  const normalized = email.trim().toLowerCase();
  return normalized.length > 0 && normalized.length <= 320 ? normalized : undefined;
}

const isPost = (req: Request): boolean => req.method === "POST";

/** Per IP: a broad cap across every sign-in route. */
export const authIpLimiter = buildLimiter({
  name: "auth-ip",
  windowMs: WINDOW_AUTH_MS,
  limit: () => intFromEnv("AUTH_IP_LIMIT", 100),
  key: ipKey,
  appliesTo: isPost,
});

/**
 * Per email: a tight cap that stops guessing against one account and email flooding of one
 * person, whatever IPs the requests come from. Requests with no usable email are skipped here
 * (the request body check rejects them anyway) and still count against the IP cap.
 */
export const authEmailLimiter = buildLimiter({
  name: "auth-email",
  windowMs: WINDOW_AUTH_MS,
  limit: () => intFromEnv("AUTH_EMAIL_LIMIT", 10),
  key: (req) => emailKey(req) ?? ipKey(req),
  appliesTo: (req) => isPost(req) && emailKey(req) !== undefined,
});

/**
 * Per signed-in user, so it needs no trustworthy IP. Mount it AFTER requireAuth.
 * Credits already cap total spend, so this is protection against bursts and runaway clients.
 */
export const generateLimiter = buildLimiter({
  name: "generate",
  windowMs: WINDOW_GENERATE_MS,
  limit: () => intFromEnv("GENERATE_LIMIT", 12),
  key: (req) => req.auth?.user.id ?? ipKey(req),
});

/**
 * Status polling for async generation. The web client asks about every 2 seconds while a run is
 * pending, so this is much looser than generateLimiter. 300 per 5 minutes is one poll per second.
 */
export const generateStatusLimiter = buildLimiter({
  name: "generate-status",
  windowMs: WINDOW_GENERATE_MS,
  limit: () => intFromEnv("GENERATE_STATUS_LIMIT", 300),
  key: (req) => req.auth?.user.id ?? ipKey(req),
});

/**
 * Reading photos. Each read is a paid AI call with large inputs, so this is tight. Credits cap the
 * total spend, this stops bursts. Mount it AFTER requireAuth.
 */
export const readImagesLimiter = buildLimiter({
  name: "read-images",
  windowMs: WINDOW_READ_IMAGES_MS,
  limit: () => intFromEnv("READ_IMAGES_LIMIT", 8),
  key: (req) => req.auth?.user.id ?? ipKey(req),
});

/** Voice typing sends a short recording to a paid speech-to-text service. Mount it AFTER requireAuth. */
export const transcribeLimiter = buildLimiter({
  name: "voice-transcribe",
  windowMs: 10 * 60 * 1000,
  limit: () => intFromEnv("VOICE_TRANSCRIBE_LIMIT", 20),
  key: (req) => req.auth?.user.id ?? ipKey(req),
});

/**
 * Edit previews run the AI model but charge the person nothing until Accept, so a rejected preview
 * costs us money. This keeps bursts and loops in check. Mount it AFTER requireAuth.
 */
export const editPreviewLimiter = buildLimiter({
  name: "edit-preview",
  windowMs: WINDOW_EDIT_PREVIEW_MS,
  limit: () => intFromEnv("EDIT_PREVIEW_LIMIT", 10),
  key: (req) => req.auth?.user.id ?? ipKey(req),
});

/** The credit estimate under the edit box. No model call, but it is asked for while the person types. */
export const editEstimateLimiter = buildLimiter({
  name: "edit-estimate",
  windowMs: WINDOW_GENERATE_MS,
  limit: () => intFromEnv("EDIT_ESTIMATE_LIMIT", 120),
  key: (req) => req.auth?.user.id ?? ipKey(req),
});

/**
 * Routes that send a person's token to GitHub, Bitbucket or Vercel, or push and deploy with it. Without
 * a cap, the connect routes would let any account test stolen tokens against those services from
 * our server (and get our address blocked), and a loop could flood a person's own repositories.
 * Mount it AFTER requireAuth.
 */
export const providerActionLimiter = buildLimiter({
  name: "provider-action",
  windowMs: WINDOW_EDIT_PREVIEW_MS,
  limit: () => intFromEnv("PROVIDER_ACTION_LIMIT", 30),
  key: (req) => req.auth?.user.id ?? ipKey(req),
});

/** The deploy status check the web app makes every 2 seconds while a Vercel preview builds. */
export const providerStatusLimiter = buildLimiter({
  name: "provider-status",
  windowMs: WINDOW_GENERATE_MS,
  limit: () => intFromEnv("PROVIDER_STATUS_LIMIT", 300),
  key: (req) => req.auth?.user.id ?? ipKey(req),
});

/** Routes that sign someone in or start a password reset. All are POST. */
export const AUTH_LIMITED_PATHS = [
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/google",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
] as const;
