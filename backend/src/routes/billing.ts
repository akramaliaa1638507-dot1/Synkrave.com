import { MODELS, modelAllowedFor } from "../config/models";
import { and, eq, inArray } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod/v4";
import { getEnv } from "../config/env";
import { db, subscriptions } from "../db";
import { PLANS, TIER_ORDER, getPlanVariants, toPublicPlan } from "../config/plans";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { getAuth, requireAuth } from "../middleware/auth";
import { paddleRequest } from "../lib/paddle";
import { confirmUpgrade, previewUpgrade } from "../lib/plan-change";

/**
 * Billing (Paddle). Two routes:
 *
 *   GET  /billing/plans      public catalog, all tiers, for the pricing screen
 *   POST /billing/checkout   builds a Paddle Checkout URL for one paid tier
 *
 * Every paid tier (starter, pro, elite, enterprise) is self-serve. Checkout returns 503
 * "billing_not_configured" for any tier whose price id env var is unset (see
 * src/config/env.ts) — nothing here needs to change once the real ids are set.
 */

const router = Router();

/** Creates a Paddle transaction and returns its payment link (our /pay page plus ?_ptxn=). */
async function createCheckoutUrl(priceId: string, userId: string): Promise<string> {
  const result = await paddleRequest("POST", "/transactions", {
    items: [{ price_id: priceId, quantity: 1 }],
    custom_data: { user_id: userId },
  });
  const url: unknown = result.data?.checkout?.url;
  if (!result.ok || typeof url !== "string" || !url.startsWith("https://")) {
    throw new HttpError(502, "checkout_unavailable", "Couldn't open checkout. Please try again in a moment.");
  }
  return url;
}

router.get(
  "/billing/plans",
  asyncHandler(async (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json({
      plans: TIER_ORDER.map((tier) => ({
        ...toPublicPlan(tier),
        // Taken from the model catalog, so the plan card can't drift from what the server allows.
        models: MODELS.filter((model) => model.status === "active" && modelAllowedFor(model.id, tier)).map((model) => model.label),
      })),
    });
  }),
);

const checkoutSchema = z.strictObject({
  tier: z.enum(["starter", "pro", "elite", "enterprise"] as const),
  interval: z.enum(["month", "year"] as const).default("month"),
});

router.post(
  "/billing/checkout",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user } = getAuth(req);
    const input = parseBody(checkoutSchema, req.body);

    const plan = PLANS[input.tier];
    // Enterprise is sold by talking to us, not by self-serve checkout.
    if (input.tier === "enterprise") {
      throw new HttpError(409, "contact_sales", "Enterprise is arranged with our team. Email hello@synkrave.com to talk about a plan.");
    }
    // A second checkout would add a second subscription next to the one already being charged.
    if (user.tier !== "free") {
      throw new HttpError(
        409,
        "already_subscribed",
        "You already have a plan. Use Upgrade on the Plans screen, or email hello@synkrave.com.",
      );
    }
    const variants = getPlanVariants(input.tier);
    const priceId = input.interval === "year" ? variants?.year : variants?.month;
    const env = getEnv();
    if (!priceId || !env.PADDLE_API_KEY) {
      throw new HttpError(503, "billing_not_configured", `${plan.name} (${input.interval}ly) isn't available for purchase yet.`);
    }

    // The server creates the transaction, so the browser can't choose whose account gets the plan.
    res.json({ url: await createCheckoutUrl(priceId, user.id) });
  }),
);

const changeSchema = z.strictObject({ tier: z.enum(["pro", "elite"] as const) });

router.post(
  "/billing/change/preview",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user } = getAuth(req);
    res.json(await previewUpgrade(user.id, parseBody(changeSchema, req.body).tier));
  }),
);

router.post(
  "/billing/change",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user } = getAuth(req);
    await confirmUpgrade(user.id, parseBody(changeSchema, req.body).tier);
    res.json({ success: true });
  }),
);

/** The person's own Paddle subscriptions that are still running. */
async function liveSubscriptions(userId: string) {
  return db
    .select()
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.userId, userId),
        eq(subscriptions.provider, "paddle"),
        inArray(subscriptions.status, ["active", "on_trial", "past_due"]),
      ),
    );
}

router.get(
  "/billing/subscription",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user } = getAuth(req);
    const rows = await liveSubscriptions(user.id);
    const ending = rows.find((row: (typeof rows)[number]) => row.cancelled);
    res.setHeader("Cache-Control", "private, no-store");
    res.json({ canCancel: rows.some((row: (typeof rows)[number]) => !row.cancelled), endsAt: ending?.endsAt ?? null });
  }),
);

/** Stops the next renewal. Paid access stays until the period ends; the webhook confirms the change. */
router.post(
  "/billing/cancel",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user } = getAuth(req);
    const open = (await liveSubscriptions(user.id)).filter((row: { cancelled: boolean }) => !row.cancelled);
    if (open.length === 0) {
      throw new HttpError(409, "nothing_to_cancel", "There is no active subscription to cancel.");
    }
    for (const row of open) {
      const result = await paddleRequest("POST", `/subscriptions/${encodeURIComponent(row.providerSubscriptionId)}/cancel`, {
        effective_from: "next_billing_period",
      });
      if (!result.ok) {
        throw new HttpError(502, "cancel_unavailable", "Couldn't cancel right now. Try again, or email hello@synkrave.com.");
      }
      const effective: unknown = result.data?.scheduled_change?.effective_at;
      await db
        .update(subscriptions)
        .set({ cancelled: true, renewsAt: null, ...(typeof effective === "string" ? { endsAt: new Date(effective) } : {}) })
        .where(eq(subscriptions.id, row.id));
    }
    res.json({ success: true });
  }),
);

export default router;
