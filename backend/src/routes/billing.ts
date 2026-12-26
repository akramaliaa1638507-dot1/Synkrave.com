import { MODELS, modelAllowedFor } from "../config/models";
import { and, desc, eq, ne } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod/v4";
import { db, subscriptions } from "../db";
import { PLANS, TIER_ORDER, getPlanPrices, toPublicPlan } from "../config/plans";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { paddlePost } from "../lib/paddle";
import { getAuth, requireAuth } from "../middleware/auth";

/**
 * Billing (Paddle). Two routes:
 *
 *   GET  /billing/plans      public catalog, all tiers, for the pricing screen
 *   POST /billing/checkout   creates a Paddle transaction and returns its checkout URL
 *   POST /billing/portal     returns a Paddle customer portal URL (cancel, card, invoices)
 *
 * Every paid tier (starter, pro, elite, enterprise) is self-serve. Checkout returns 503
 * "billing_not_configured" for any tier whose price id env var is unset (see
 * src/config/env.ts) — nothing here needs to change once the real ids are set.
 */

const router = Router();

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
      throw new HttpError(409, "already_subscribed", "You already have a plan. Email hello@synkrave.com to change it.");
    }
    const prices = getPlanPrices(input.tier);
    const priceId = input.interval === "year" ? prices?.year : prices?.month;
    if (!priceId) {
      throw new HttpError(503, "billing_not_configured", `${plan.name} (${input.interval}ly) isn't available for purchase yet.`);
    }

    // custom_data is set here, on the server, and Paddle copies it to the subscription.
    const transaction = await paddlePost("/transactions", {
      items: [{ price_id: priceId, quantity: 1 }],
      custom_data: { user_id: user.id },
    });
    const url = transaction.checkout?.url;
    // Null until a default payment link is set in the Paddle dashboard.
    if (!url) throw new HttpError(503, "billing_not_configured", "Checkout isn't configured yet.");
    res.json({ url });
  }),
);

router.post(
  "/billing/portal",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user } = getAuth(req);
    const [subscription] = await db
      .select({ customerId: subscriptions.providerCustomerId, id: subscriptions.providerSubscriptionId })
      .from(subscriptions)
      .where(and(eq(subscriptions.userId, user.id), eq(subscriptions.provider, "paddle"), ne(subscriptions.status, "expired")))
      .orderBy(desc(subscriptions.providerUpdatedAt))
      .limit(1);
    if (!subscription) {
      throw new HttpError(404, "no_subscription", "No active subscription was found. Email hello@synkrave.com for help.");
    }
    const session = await paddlePost(`/customers/${encodeURIComponent(subscription.customerId)}/portal-sessions`, {
      subscription_ids: [subscription.id],
    });
    res.json({ url: session.urls.general.overview });
  }),
);

export default router;
