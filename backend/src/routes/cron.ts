import { timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { getEnv } from "../config/env";
import { HttpError, asyncHandler } from "../lib/http";
import { sweepLapsedSubscriptions } from "../lib/subscription-sweep";

/**
 * Scheduled jobs. Not session-authenticated: Vercel Cron calls these paths (see "crons" in
 * backend/vercel.json) and proves itself with "Authorization: Bearer <CRON_SECRET>", which Vercel
 * adds automatically when a project environment variable named CRON_SECRET exists. The same
 * header works for a manual run with curl.
 *
 *   GET /api/cron/subscription-sweep   mark lapsed cancelled subscriptions expired and fix tiers
 *
 * Vercel only runs crons against the production deployment, and sends GET requests.
 */

const router = Router();

function bearerMatches(header: string | undefined, secret: string): boolean {
  if (header === undefined || !header.startsWith("Bearer ")) return false;
  const given = Buffer.from(header.slice("Bearer ".length), "utf8");
  const expected = Buffer.from(secret, "utf8");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

router.get(
  "/cron/subscription-sweep",
  asyncHandler(async (req, res) => {
    const secret = getEnv().CRON_SECRET;
    if (secret === undefined) {
      throw new HttpError(503, "cron_not_configured", "CRON_SECRET is not set.");
    }
    if (!bearerMatches(req.get("authorization"), secret)) {
      throw new HttpError(401, "invalid_cron_secret", "Cron authorization failed.");
    }

    const result = await sweepLapsedSubscriptions();
    console.log("[cron] subscription sweep", result);
    if (result.staleActive > 0) {
      console.warn(
        `[cron] ${result.staleActive} active subscription(s) are more than 7 days past their renewal date. ` +
          "A Lemon Squeezy event was probably lost. Check them in the Lemon Squeezy dashboard.",
      );
    }

    res.setHeader("Cache-Control", "no-store");
    res.json(result);
  }),
);

export default router;
