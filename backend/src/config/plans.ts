import type { MembershipTier } from "../db/schema";
import { getEnv } from "./env";

/**
 * Plan catalog and run limits. The backend is the only authority on these numbers.
 * The client may display them but never decides anything from them.
 *
 * Limits:
 * - free:       1 successful run for the whole life of the account (grocery template only).
 * - starter:    50 runs per month.
 * - pro:        150 runs per month. (Renamed from "growth" — see migration
 *               manual_rename_growth_to_pro.sql. The enum value on disk is now "pro".)
 * - elite:      PLACEHOLDER runs/price — not yet finalized, see note below.
 * - enterprise: PLACEHOLDER — sold off-platform, no self-serve checkout (see billing.ts).
 * A "run" is one non-failed generation, weighted by generation_history.run_cost.
 *
 * Prices are what the Lemon Squeezy variants are configured with. Lemon Squeezy stays
 * the source of truth for what a customer is actually charged.
 *
 * NOTE: elite and enterprise numbers below are placeholders inserted only to satisfy
 * the TypeScript Record<MembershipTier, PlanDefinition> requirement and unblock the
 * build. They have not been confirmed as real pricing. Update before advertising them
 * anywhere public.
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
    description: "One free Simple Grocery Store blueprint per account, for life.",
    priceUsdMonthly: 0,
    priceUsdYearly: null,
    limit: { kind: "lifetime", runs: 1 },
  },
  starter: {
    tier: "starter",
    name: "Starter",
    description: "50 blueprint runs per month across every template.",
    priceUsdMonthly: 8,
    priceUsdYearly: 80,
    limit: { kind: "monthly", runs: 50 },
  },
  pro: {
    tier: "pro",
    name: "Pro",
    description: "150 blueprint runs per month across every template.",
    priceUsdMonthly: 19,
    priceUsdYearly: 190,
    limit: { kind: "monthly", runs: 150 },
  },
  elite: {
    tier: "elite",
    name: "Elite",
    description: "PLACEHOLDER — 400 blueprint runs per month, priority queue.",
    priceUsdMonthly: 49,
    priceUsdYearly: 490,
    limit: { kind: "monthly", runs: 400 },
  },
  enterprise: {
    tier: "enterprise",
    name: "Enterprise",
    description: "Custom volume and terms — contact sales.",
    priceUsdMonthly: 0,
    priceUsdYearly: null,
    limit: { kind: "monthly", runs: 0 },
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
