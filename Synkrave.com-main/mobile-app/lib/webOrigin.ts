import { Platform } from "react-native";

/**
 * The one public address of the web app. It is the origin registered in Google Cloud Console
 * (Authorised JavaScript origins and Authorised redirect URIs), so Google sign-in can only work
 * here. The www host is the primary domain. The bare synkrave.com domain only exists to be
 * redirected here (Vercel does it with a 308, and the code below is the backup).
 */
export const CANONICAL_WEB_ORIGIN = "https://www.synkrave.com";

const CANONICAL_HOSTNAME = new URL(CANONICAL_WEB_ORIGIN).hostname;

/** The bare domain. Not canonical: anyone who lands on it is sent to the www address. */
const APEX_HOSTNAME = CANONICAL_HOSTNAME.replace(/^www\./, "");

function currentHostname(): string | null {
  if (Platform.OS !== "web" || typeof window === "undefined") return null;
  return window.location.hostname;
}

export function isCanonicalWebHost(): boolean {
  return currentHostname() === CANONICAL_HOSTNAME;
}

/**
 * Set from Vercel's own VERCEL_ENV by the "env" mapping in mobile-app/vercel.json:
 * "production" on the production deployment, "preview" on every branch/PR deployment,
 * undefined for anything not built by Vercel (local `expo export`, etc).
 */
const VERCEL_ENV = process.env.EXPO_PUBLIC_VERCEL_ENV;

/**
 * The production deployment is also served at its own address (synkrave-<hash>-<team>.vercel.app
 * or the bare synkrave.com). Google rejects those as a redirect URI, so a real user who lands on
 * one is sent to the registered origin, keeping the path, query and hash.
 *
 * Preview deployments (branch and PR builds) are deliberately left alone: they need to stay put
 * so they can be reviewed. Google sign-in still won't complete there, since Google Cloud Console
 * only has https://www.synkrave.com registered as a redirect URI, but email/password sign-in and
 * everything else works normally on the preview's own URL.
 *
 * Returns true when a redirect was started, so the caller can skip rendering.
 */
export function redirectToCanonicalOrigin(): boolean {
  if (VERCEL_ENV !== "production") return false;

  // Kill switch: set EXPO_PUBLIC_DISABLE_CANONICAL_REDIRECT=1 in Vercel and redeploy to stop
  // sending visitors to https://www.synkrave.com, for example while that domain's DNS is broken.
  // Google sign-in will not complete on other origins while this is on.
  if (process.env.EXPO_PUBLIC_DISABLE_CANONICAL_REDIRECT === "1") return false;

  const hostname = currentHostname();
  if (hostname === null) return false;

  const isStrayHost = hostname.endsWith(".vercel.app") || hostname === APEX_HOSTNAME;
  if (!isStrayHost) return false;

  const { pathname, search, hash } = window.location;
  window.location.replace(`${CANONICAL_WEB_ORIGIN}${pathname}${search}${hash}`);
  return true;
}
