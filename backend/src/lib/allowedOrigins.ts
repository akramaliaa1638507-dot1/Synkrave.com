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
 *
 * Adding the Next.js site:
 * - Production: put its exact origin in CORS_ORIGIN (comma list), for example
 *   "https://app.synkrave.com". A bare "<project>.vercel.app" address is NOT trusted on its own:
 *   anyone can register a project with a name like "synkrave-x" on their own account, so only
 *   addresses that contain this team's slug (below) count as ours.
 * - Previews: any project in this team whose name starts with "synkrave-" (or is "synkrave")
 *   matches PREVIEW_ORIGIN automatically, so name the Next.js project "synkrave-web".
 * - ALLOW_LOCALHOST_ORIGINS=false switches localhost off. It defaults to on. Turn it off in
 *   production once local development uses a local API.
 *
 * Origins that pass isKnownOrigin() are the only ones allowed to send cookies cross-origin
 * (see app.ts) and the only ones accepted for state-changing cookie requests
 * (see middleware/auth.ts).
 */
const PRODUCTION_ORIGINS = ["https://synkrave.com", "https://www.synkrave.com"];
const PREVIEW_ORIGIN = /^https:\/\/synkrave-[a-z0-9-]+-akinvestglobaltradex786818-creators-projects\.vercel\.app$/;
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const normalizeOrigin = (origin: string): string => origin.trim().replace(/\/+$/, "").toLowerCase();

function localhostAllowed(): boolean {
  return process.env.ALLOW_LOCALHOST_ORIGINS?.trim().toLowerCase() !== "false";
}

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
  if (config().allowed.has(normalized) || PREVIEW_ORIGIN.test(normalized)) return true;
  return localhostAllowed() && LOCAL_ORIGIN.test(normalized);
}

/** CORS rule. No Origin header (native app, curl, server-to-server) is always allowed. */
export function corsAllowsOrigin(origin: string | undefined): boolean {
  if (origin === undefined || config().reflectAny) return true;
  return isKnownOrigin(origin);
}
