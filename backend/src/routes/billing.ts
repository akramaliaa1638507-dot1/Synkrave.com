import { MODELS, modelAllowedFor } from "../config/models";
import { Router } from "express";
import { z } from "zod/v4";
import { getEnv } from "../config/env";
import { PLANS, TIER_ORDER, getPlanVariants, toPublicPlan } from "../config/plans";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { getAuth, requireAuth } from "../middleware/auth";

/**
 * Billing (Lemon Squeezy). Two routes:
 *
 *   GET  /billing/plans      public catalog, all tiers, for the pricing screen
 *   POST /billing/checkout   builds a Lemon Squeezy Hosted Checkout URL for one paid tier
 *
 * Every paid tier (starter, pro, elite, enterprise) is self-serve. Checkout returns 503
 * "billing_not_configured" for any tier whose variant id env var is unset (see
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
    const variants = getPlanVariants(input.tier);
    const variantId = input.interval === "year" ? variants?.year : variants?.month;

    if (!variantId) {
      throw new HttpError(
        503,
        "billing_not_configured",
        `${plan.name} (${input.interval}ly) isn't available for purchase yet. Our Lemon Squeezy store is pending approval — check back soon.`,
      );
    }

    const env = getEnv();
    const storeSubdomain = env.LEMONSQUEEZY_STORE_SUBDOMAIN;
    if (!storeSubdomain) {
      throw new HttpError(503, "billing_not_configured", "Billing isn't configured yet.");
    }

    const checkoutUrl = new URL(`https://${storeSubdomain}.lemonsqueezy.com/checkout/buy/${variantId}`);
    checkoutUrl.searchParams.set("checkout[email]", user.email);
    checkoutUrl.searchParams.set("checkout[custom][user_id]", user.id);
    checkoutUrl.searchParams.set("checkout[custom][tier]", input.tier);
    // Embedded/overlay-friendly on web; native just opens it as a normal browser tab.
    checkoutUrl.searchParams.set("embed", "1");

    res.json({ url: checkoutUrl.toString() });
  }),
);

export default router;
