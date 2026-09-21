import type { RequestHandler, Request } from "express";
import type { UserRole } from "@workspace/db";
import { HttpError, asyncHandler } from "../lib/http";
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

/**
 * Requires a valid session. Sets `req.auth`.
 * The role and tier on `req.auth.user` come from the database on every request.
 */
export const requireAuth: RequestHandler = asyncHandler(async (req, res, next) => {
  const token = extractBearerToken(req.get("authorization"));
  if (token === undefined) {
    res.setHeader("WWW-Authenticate", "Bearer");
    throw unauthenticated();
  }

  const context = await findActiveSession(token);
  if (context === undefined) {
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

const requireOneOf = (roles: readonly UserRole[]): RequestHandler => (req, _res, next) => {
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
