/**
 * Name of the browser sign-in cookie. It is set by the backend (backend/src/lib/sessionCookie.ts)
 * and is HttpOnly, so only the server can read it.
 *
 * app/page.tsx uses it ONLY as a hint about what to render first (landing page or app).
 * It is never proof of being signed in and nothing is gated or redirected on it. The real
 * answer always comes from /api/auth/me (hooks/use-session.ts).
 */
export const SESSION_COOKIE_NAME = "synkrave_session";
