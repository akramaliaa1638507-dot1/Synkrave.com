import type { Request, Response } from "express";

/**
 * Browser sign-in cookie.
 *
 * On the web the session token lives in an HttpOnly cookie instead of localStorage, so no script
 * on the page (including injected ones) can read it. Native apps have no cookie jar and keep
 * using the Bearer token from the login response.
 *
 * Which one a client gets is decided by one request header the web app always sends:
 *   X-Synkrave-Client: web
 * Login, register and Google sign-in then set the cookie and leave the token out of the JSON.
 *
 * The cookie is HttpOnly, SameSite=Lax (not sent on cross-site POSTs) and Secure on https. It
 * has no Domain, so it belongs to exactly the address the browser used. On the live site the
 * browser talks to https://www.synkrave.com/api/... and Vercel forwards that to this backend, so
 * the cookie belongs to www.synkrave.com.
 */
export const SESSION_COOKIE_NAME = "synkrave_session";
export const WEB_CLIENT_HEADER = "x-synkrave-client";

export function parseCookies(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (header === undefined || header.length > 4096) {
    return cookies;
  }
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (name !== "" && !(name in cookies)) {
      cookies[name] = value;
    }
  }
  return cookies;
}

export function readSessionCookie(req: Request): string | undefined {
  const value = parseCookies(req.get("cookie"))[SESSION_COOKIE_NAME];
  return value === undefined || value === "" ? undefined : value;
}

/** True when the caller is the web app, which wants a cookie rather than a token in the body. */
export function wantsCookieSession(req: Request): boolean {
  return req.get(WEB_CLIENT_HEADER)?.trim().toLowerCase() === "web";
}

function isHttps(req: Request): boolean {
  const forwarded = req.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  return forwarded === "https" || req.secure;
}

export function setSessionCookie(req: Request, res: Response, token: string, expiresAt: Date): void {
  const maxAge = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
  const parts = [`${SESSION_COOKIE_NAME}=${token}`, "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${maxAge}`];
  if (isHttps(req)) parts.push("Secure");
  res.append("Set-Cookie", parts.join("; "));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const parts = [`${SESSION_COOKIE_NAME}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (isHttps(req)) parts.push("Secure");
  res.append("Set-Cookie", parts.join("; "));
}
