import { timingSafeEqual } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { Router } from "express";
import { getEnv } from "../config/env";
import { aiBalanceTopups, db, users } from "../db";
import { getAiBalance, LOW_BALANCE_DAYS, LOW_BALANCE_USD } from "../lib/ai-balance";
import { sendEmail } from "../lib/mailer";
import { HttpError, asyncHandler } from "../lib/http";
import { sweepLapsedSubscriptions } from "../lib/subscription-sweep";

/**
 * Scheduled jobs. Not session-authenticated: Vercel Cron calls these paths (see "crons" in
 * backend/vercel.json) and proves itself with "Authorization: Bearer <CRON_SECRET>", which Vercel
 * adds automatically when a project environment variable named CRON_SECRET exists. The same
 * header works for a manual run with curl.
 *
 *   GET /api/cron/subscription-sweep   mark lapsed cancelled subscriptions expired and fix tiers
 *   GET /api/cron/ai-balance-alert     email the admins when the estimated AI balance is low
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

const ALERT_REPEAT_MS = 3 * 86_400_000;

router.get(
  "/cron/ai-balance-alert",
  asyncHandler(async (req, res) => {
    const secret = getEnv().CRON_SECRET;
    if (secret === undefined) {
      throw new HttpError(503, "cron_not_configured", "CRON_SECRET is not set.");
    }
    if (!bearerMatches(req.get("authorization"), secret)) {
      throw new HttpError(401, "invalid_cron_secret", "Cron authorization failed.");
    }

    res.setHeader("Cache-Control", "no-store");
    const balance = await getAiBalance();
    if (!balance.configured || !balance.low) {
      res.json({ sent: 0, reason: balance.configured ? "balance_ok" : "no_topup_entered" });
      return;
    }
    const last = balance.lowAlertSentAt;
    if (last !== null && Date.now() - last.getTime() < ALERT_REPEAT_MS) {
      res.json({ sent: 0, reason: "already_alerted_recently" });
      return;
    }

    const admins = await db
      .select({ email: users.email })
      .from(users)
      .where(and(eq(users.role, "admin"), isNull(users.disabledAt)));
    const days = balance.daysLeft === null ? "unknown" : String(balance.daysLeft);
    const text = [
      "Your estimated AI provider balance is low.",
      "",
      `Estimated balance left: $${balance.remainingUsd.toFixed(2)}`,
      `Days left at the 7-day rate: ${days}`,
      `You get this email when the balance is below $${LOW_BALANCE_USD} or under ${LOW_BALANCE_DAYS} days. It repeats every 3 days until you enter a new top-up in Admin: Stats.`,
      "",
      "This is an estimate. The provider has no balance API, so compare it with the provider's own page.",
    ].join("\n");
    const html = `<p>Your estimated AI provider balance is low.</p><p>Estimated balance left: <strong>$${balance.remainingUsd.toFixed(2)}</strong><br>Days left at the 7-day rate: <strong>${days}</strong></p><p>You get this email when the balance is below $${LOW_BALANCE_USD} or under ${LOW_BALANCE_DAYS} days. It repeats every 3 days until you enter a new top-up in Admin: Stats.</p><p>This is an estimate. The provider has no balance API, so compare it with the provider's own page.</p>`;

    let sent = 0;
    for (const admin of admins) {
      try {
        await sendEmail({ to: admin.email, subject: "Synkrave: AI balance is low", html, text });
        sent += 1;
      } catch (error) {
        console.warn("[cron] AI balance email failed", error instanceof Error ? error.name : "unknown");
      }
    }
    if (sent > 0) {
      await db.update(aiBalanceTopups).set({ lowAlertSentAt: new Date() }).where(eq(aiBalanceTopups.id, balance.topUpId));
    }
    console.log("[cron] ai balance alert", { sent, admins: admins.length });
    res.json({ sent, admins: admins.length });
  }),
);

export default router;
