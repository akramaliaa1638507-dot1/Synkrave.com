import { Platform } from "react-native";

/**
 * The one public address of the web app. It is the only origin registered in
 * Google Cloud Console (Authorised redirect URIs), so Google sign-in can only work here.
 */
export const CANONICAL_WEB_ORIGIN = "https://synkrave.com";

const CANONICAL_HOSTNAME = new URL(CANONICAL_WEB_ORIGIN).hostname;

function currentHostname(): string | null {
  if (Platform.OS !== "web" || typeof window === "undefined") return null;
  return window.location.hostname;
}

export function isCanonicalWebHost(): boolean {
  return currentHostname() === CANONICAL_HOSTNAME;
}

/**
 * Vercel also serves every build at its own address (synkrave-<hash>-<team>.vercel.app).
 * Those are frozen snapshots of one old build, and Google rejects them as a redirect URI.
 * Anyone landing on one is sent to the real site, keeping the path, query and hash.
 * Returns true when a redirect was started, so the caller can skip rendering.
 */
export function redirectToCanonicalOrigin(): boolean {
  const hostname = currentHostname();
  if (hostname === null) return false;

  const isStrayHost = hostname.endsWith(".vercel.app") || hostname === `www.${CANONICAL_HOSTNAME}`;
  if (!isStrayHost) return false;

  const { pathname, search, hash } = window.location;
  window.location.replace(`${CANONICAL_WEB_ORIGIN}${pathname}${search}${hash}`);
  return true;
}
