import { getEnv } from "../config/env";

/**
 * The one list of web addresses the API trusts. Two things read it:
 *   - CORS in app.ts (which browsers may read API responses), and
 *   - the cookie sign-in check in middleware/auth.ts (which pages may send a signed-in
 *     request that changes something).
 *
 * Browsers send an `Origin` header like `https://www.synkrave.com` (never with a trailing slash).
 *
 * - FRONTEND_URL and CORS_ORIGIN both unset -> CORS reflects any origin. The cookie check is
 *   never this loose: it always uses the strict list below.
 * - Either set (CORS_ORIGIN may be a comma list) -> those origins, normalised (trailing slash /
 *   case ignored), plus the production site, this team's preview deployments and localhost.
 *   "*" in CORS_ORIGIN means any origin for CORS only.
 */
const PRODUCTION_ORIGINS = ["https://synkrave.com", "https://www.synkrave.com"];
const PREVIEW_ORIGIN = /^https:\/\/synkrave-[a-z0-9-]+-akinvestglobaltradex786818-creators-projects\.vercel\.app$/;
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const normalizeOrigin = (origin: string): string => origin.trim().replace(/\/+$/, "").toLowerCase();

interface OriginConfig {
  reflectAny: boolean;
  allowed: Set<string>;
}

let cached: OriginConfig | undefined;

function config(): OriginConfig {
  if (cached) return cached;
  const env = getEnv();
  const configured = [env.FRONTEND_URL, env.CORS_ORIGIN]
    .filter((value): value is string => Boolean(value))
    .join(",")
    .split(",")
    .map(normalizeOrigin)
    .filter(Boolean);
  cached = {
    reflectAny: configured.length === 0 || configured.includes("*"),
    allowed: new Set([...PRODUCTION_ORIGINS, ...configured.filter((origin) => origin !== "*")]),
  };
  return cached;
}

/** Strict: true only for an origin that is really one of ours. Never true for "any origin". */
export function isKnownOrigin(origin: string): boolean {
  const normalized = normalizeOrigin(origin);
  return config().allowed.has(normalized) || PREVIEW_ORIGIN.test(normalized) || LOCAL_ORIGIN.test(normalized);
}

/** CORS rule. No Origin header (native app, curl, server-to-server) is always allowed. */
export function corsAllowsOrigin(origin: string | undefined): boolean {
  if (origin === undefined || config().reflectAny) return true;
  return isKnownOrigin(origin);
}

