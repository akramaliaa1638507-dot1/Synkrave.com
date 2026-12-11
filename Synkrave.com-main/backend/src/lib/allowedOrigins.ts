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
 * - PREVIEW_ORIGIN_TEAM_SLUG replaces the Vercel team slug used by the preview pattern (the
 *   part of a preview address between the project name and ".vercel.app"). It defaults to this
 *   team's slug. PREVIEW_ORIGINS=false switches the preview pattern off entirely, for example
 *   once the Next.js site has its own fixed address listed in CORS_ORIGIN.
 * - ALLOW_LOCALHOST_ORIGINS=false switches localhost off. It defaults to on, so existing local
 *   development against the live API keeps working. Turn it off in production once local
 *   development uses a local API. While it is on in production, a warning is logged once at
 *   start-up (warnIfLocalhostTrusted below), so it cannot be forgotten.
 *
 * Origins that pass isKnownOrigin() are the only ones allowed to send cookies cross-origin
 * (see app.ts) and the only ones accepted for state-changing cookie requests
 * (see middleware/auth.ts).
 */
const PRODUCTION_ORIGINS = ["https://synkrave.com", "https://www.synkrave.com"];
const DEFAULT_PREVIEW_TEAM_SLUG = "akinvestglobaltradex786818-creators-projects";
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const normalizeOrigin = (origin: string): string => origin.trim().replace(/\/+$/, "").toLowerCase();

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Preview deployments of this team's projects named "synkrave-*". Built from the team slug each
 * time it changes (cheap), so tests and the environment variable are always honoured. A slug that
 * is not plain lower-case letters, digits and dashes is ignored in favour of the default, so a
 * typo in the setting can never widen the pattern.
 */
let previewPattern: { slug: string; regex: RegExp } | undefined;

function previewOriginRegex(): RegExp | undefined {
  if (process.env.PREVIEW_ORIGINS?.trim().toLowerCase() === "false") return undefined;
  const raw = process.env.PREVIEW_ORIGIN_TEAM_SLUG?.trim().toLowerCase();
  const slug = raw !== undefined && /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(raw) ? raw : DEFAULT_PREVIEW_TEAM_SLUG;
  if (previewPattern?.slug !== slug) {
    previewPattern = {
      slug,
      regex: new RegExp(`^https:\\/\\/synkrave-[a-z0-9-]+-${escapeRegExp(slug)}\\.vercel\\.app$`),
    };
  }
  return previewPattern.regex;
}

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
  if (config().allowed.has(normalized) || previewOriginRegex()?.test(normalized) === true) return true;
  return localhostAllowed() && LOCAL_ORIGIN.test(normalized);
}

/**
 * Logs one warning at start-up when this is a production deployment that still trusts localhost
 * origins. Trusting localhost lets a page on someone's own machine send cookie requests, which is
 * only wanted for local development. Switch it off with ALLOW_LOCALHOST_ORIGINS=false.
 */
export function warnIfLocalhostTrusted(): void {
  if (process.env.NODE_ENV === "production" && localhostAllowed()) {
    console.warn(
      "[origins] localhost origins are trusted in production. Set ALLOW_LOCALHOST_ORIGINS=false once local development no longer needs the live API.",
    );
  }
}

/** CORS rule. No Origin header (native app, curl, server-to-server) is always allowed. */
export function corsAllowsOrigin(origin: string | undefined): boolean {
  if (origin === undefined || config().reflectAny) return true;
  return isKnownOrigin(origin);
}
