import type { MembershipTier } from "../db/schema";
import { getEnv } from "./env";

/**
 * Plan catalog and run limits. The backend is the only authority on these numbers.
 * The client may display them but never decides anything from them.
 *
 * Limits:
 * - free:       1 successful run for the whole life of the account, any template.
 * - starter:    300 runs per month.
 * - pro:        1,200 runs per month. (Renamed from "growth" — the enum value on disk is
 *               now "pro", changed via `ALTER TYPE membership_tier RENAME VALUE 'growth'
 *               TO 'pro'` run directly in Neon.)
 * - elite:      4,000 runs per month, priority queue.
 * - enterprise: 25,000 runs per month, custom volume/SLA — sold off-platform, no self-serve
 *               checkout (see billing.ts, which excludes it from checkoutSchema).
 * A "run" is one non-failed generation, weighted by generation_history.run_cost.
 *
 * Prices are what the Lemon Squeezy variants are configured with. Lemon Squeezy stays
 * the source of truth for what a customer is actually charged, except for enterprise,
 * which is negotiated directly and never goes through Lemon Squeezy checkout.
 *
 * NOTE: these are described to users as "credits" in some UI copy, but the underlying
 * mechanism here is a monthly-resetting run limit, not a consumable balance. A real
 * consumable-token wallet (deducted per generation, never resets, top-up anytime) is a
 * separate, not-yet-built system — do not describe these as one-time purchased credits
 * anywhere user-facing until that system exists.
 */

export interface PlanLimit {
  readonly kind: "lifetime" | "monthly";
  readonly runs: number;
}

/** Lemon Squeezy variant id per billing interval, or null while the tier isn't sellable yet. */
export interface PlanVariants {
  readonly month: string | null;
  readonly year: string | null;
}

export interface PlanDefinition {
  readonly tier: MembershipTier;
  readonly name: string;
  readonly description: string;
  readonly priceUsdMonthly: number;
  readonly priceUsdYearly: number | null;
  readonly limit: PlanLimit;
  /** undefined for free and enterprise, which are never sold through Lemon Squeezy self-serve checkout. */
  readonly variants?: PlanVariants;
}

export const PLANS: Readonly<Record<MembershipTier, PlanDefinition>> = Object.freeze({
  free: {
    tier: "free",
    name: "Free",
    description: "One free blueprint per account, for life. Any template, your choice.",
    priceUsdMonthly: 0,
    priceUsdYearly: null,
    limit: { kind: "lifetime", runs: 1 },
  },
  starter: {
    tier: "starter",
    name: "Starter",
    description: "300 blueprint runs per month across every template.",
    priceUsdMonthly: 9,
    priceUsdYearly: 90,
    limit: { kind: "monthly", runs: 300 },
  },
  pro: {
    tier: "pro",
    name: "Pro",
    description: "1,200 blueprint runs per month across every template.",
    priceUsdMonthly: 29,
    priceUsdYearly: 290,
    limit: { kind: "monthly", runs: 1200 },
  },
  elite: {
    tier: "elite",
    name: "Elite",
    description: "4,000 blueprint runs per month, with priority queue.",
    priceUsdMonthly: 79,
    priceUsdYearly: 790,
    limit: { kind: "monthly", runs: 4000 },
  },
  enterprise: {
    tier: "enterprise",
    name: "Enterprise",
    description: "Custom volume, pooled seats and an SLA — starting at $299/mo, contact sales for exact pricing.",
    priceUsdMonthly: 299,
    priceUsdYearly: null,
    limit: { kind: "monthly", runs: 25000 },
  },
});

/** Lowest to highest. */
export const TIER_ORDER: readonly MembershipTier[] = ["free", "starter", "pro", "elite", "enterprise"];

export function tierRank(tier: MembershipTier): number {
  return TIER_ORDER.indexOf(tier);
}

export function tierAtLeast(tier: MembershipTier, minimum: MembershipTier): boolean {
  return tierRank(tier) >= tierRank(minimum);
}

export function getPlan(tier: MembershipTier): PlanDefinition {
  return PLANS[tier];
}

/** Plain copy safe to send to a client. */
export function toPublicPlan(tier: MembershipTier): PlanDefinition {
  const plan = PLANS[tier];
  return { ...plan, limit: { ...plan.limit } };
}

/**
 * Variant ids read from env, per self-serve paid tier. Kept out of PLANS itself so PLANS
 * stays a static, importable-anywhere constant that never depends on env being loaded
 * first. Returns null for either interval that isn't configured yet, and null outright
 * for "free" and "enterprise", neither of which is sold through self-serve checkout.
 */
export function getPlanVariants(tier: MembershipTier): PlanVariants | null {
  if (tier === "free" || tier === "enterprise") return null;
  const env = getEnv();
  if (tier === "starter") {
    return {
      month: env.LEMONSQUEEZY_STARTER_MONTHLY_VARIANT_ID ?? null,
      year: env.LEMONSQUEEZY_STARTER_YEARLY_VARIANT_ID ?? null,
    };
  }
  if (tier === "pro") {
    return {
      month: env.LEMONSQUEEZY_PRO_MONTHLY_VARIANT_ID ?? null,
      year: env.LEMONSQUEEZY_PRO_YEARLY_VARIANT_ID ?? null,
    };
  }
  // elite
  return {
    month: env.LEMONSQUEEZY_ELITE_MONTHLY_VARIANT_ID ?? null,
    year: env.LEMONSQUEEZY_ELITE_YEARLY_VARIANT_ID ?? null,
  };
        }
