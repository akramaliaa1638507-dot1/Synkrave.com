import type { RequestHandler, Request } from "express";
import type { UserRole } from "../db";
import { HttpError, asyncHandler } from "../lib/http";
import { isKnownOrigin } from "../lib/allowedOrigins";
import { clearSessionCookie, readSessionCookie } from "../lib/sessionCookie";
import { extractBearerToken, findActiveSession, type AuthContext } from "../lib/sessions";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

function unauthenticated(): HttpError {
  return new HttpError(401, "unauthenticated", "Please sign in to continue.");
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Cookie sign-in only: a request that changes something must come from one of our own pages.
 * SameSite=Lax already keeps browsers from attaching the cookie to cross-site POSTs; this is
 * the second lock. Browsers always send `Origin` on such requests. If it is missing,
 * `Sec-Fetch-Site: same-origin` is accepted instead. Bearer-token requests skip this check
 * because a token is not attached automatically by the browser.
 */
function assertTrustedOrigin(req: Request): void {
  const origin = req.get("origin");
  if (origin !== undefined) {
    if (isKnownOrigin(origin)) return;
  } else if (req.get("sec-fetch-site") === "same-origin") {
    return;
  }
  throw new HttpError(403, "untrusted_origin", "This request was blocked because it didn't come from Synkrave.");
}

/**
 * Requires a valid session. Sets `req.auth`.
 * The token comes from the Authorization header (native apps, older web sessions) or, if there
 * is none, from the HttpOnly session cookie (the web app). The header wins when both exist.
 * The role and tier on `req.auth.user` come from the database on every request.
 */
export const requireAuth: RequestHandler = asyncHandler(async (req, res, next) => {
  const bearer = extractBearerToken(req.get("authorization"));
  const cookieToken = bearer === undefined ? readSessionCookie(req) : undefined;
  const token = bearer ?? cookieToken;
  const viaCookie = bearer === undefined && cookieToken !== undefined;

  if (token === undefined) {
    res.setHeader("WWW-Authenticate", "Bearer");
    throw unauthenticated();
  }

  if (viaCookie && !SAFE_METHODS.has(req.method)) {
    assertTrustedOrigin(req);
  }

  const context = await findActiveSession(token);
  if (context === undefined) {
    // A dead cookie is removed so the browser stops sending it. (A database problem throws a 503
    // from findActiveSession instead and never reaches here, so a hiccup never deletes a cookie.)
    if (viaCookie) {
      clearSessionCookie(req, res);
    }
    res.setHeader("WWW-Authenticate", 'Bearer error="invalid_token"');
    throw unauthenticated();
  }

  req.auth = context;
  next();
});

/** Use inside a handler that already ran behind requireAuth. */
export function getAuth(req: Request): AuthContext {
  if (req.auth === undefined) {
    throw unauthenticated();
  }
  return req.auth;
}

const requireOneOf =
  (roles: readonly UserRole[]): RequestHandler =>
  (req, _res, next) => {
    const { user } = getAuth(req);
    if (!roles.includes(user.role)) {
      next(new HttpError(403, "forbidden", "You do not have permission to do that."));
      return;
    }
    next();
  };

/** Spread into a route: `router.get("/x", ...requireRole("admin"), handler)`. */
export function requireRole(...roles: UserRole[]): RequestHandler[] {
  return [requireAuth, requireOneOf(roles)];
}
