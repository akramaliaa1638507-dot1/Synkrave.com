import type { RequestHandler } from "express";

/**
 * Headers for every /api response.
 *
 *   X-Content-Type-Options: nosniff   a browser must not guess a type for our JSON.
 *   Referrer-Policy: no-referrer      an API answer never needs to tell another site where it came from.
 *   Cache-Control: no-store           the default for the whole API. Almost every answer is about one
 *                                     signed-in person (projects, blueprints, connections), so no
 *                                     browser, proxy or CDN may keep a copy. A route that sets its own
 *                                     Cache-Control later (some already do) overrides this one.
 *
 * Mount it once, before the routes. Pages are not covered here: their headers live in
 * web-frontend/next.config.ts.
 */
export const apiSecurityHeaders: RequestHandler = (_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "no-store");
  next();
};
