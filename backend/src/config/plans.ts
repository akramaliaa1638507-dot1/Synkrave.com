import type { MembershipTier } from "../db/schema";
import { getEnv } from "./env";

/**
 * Plan catalog and credit limits. The backend is the only authority on these numbers.
 * The client may display them but never decides anything from them.
 *
 * Limits (the field is still called `runs` internally; users see it as credits):
 * - free:       one free blueprint for the account, any template. One-time, never renews.
 * - starter:    300 credits per month.
 * - pro:        1,200 credits per month. (Renamed from "growth" — the enum value on disk is
 *               now "pro", changed via `ALTER TYPE membership_tier RENAME VALUE 'growth'
 *               TO 'pro'` run directly in Neon.)
 * - elite:      4,000 credits per month, priority queue.
 * - enterprise: 25,000 credits per month at $299/mo, sold through the same self-serve
 *               Lemon Squeezy checkout as every other paid tier (see billing.ts).
 * A generation or an edit uses credits based on its size (weighted by
 * generation_history.run_cost). It is not a fixed "one blueprint" count.
 *
 * Prices are what the Lemon Squeezy variants are configured with. Lemon Squeezy stays
 * the source of truth for what a customer is actually charged.
 *
 * On a paid purchase, the verified Lemon Squeezy webhook (routes/webhooks.ts) grants
 * `limit.runs` tokens into the token wallet (lib/tokenWallet.ts), each grant expiring
 * 365 days after it is issued.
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
  /** undefined for free, which is never sold through Lemon Squeezy checkout. */
  readonly variants?: PlanVariants;
}

export const PLANS: Readonly<Record<MembershipTier, PlanDefinition>> = Object.freeze({
  free: {
    tier: "free",
    name: "Free",
    description: "A one-time free blueprint to try Synkrave. All templates included.",
    priceUsdMonthly: 0,
    priceUsdYearly: null,
    limit: { kind: "lifetime", runs: 1 },
  },
  starter: {
    tier: "starter",
    name: "Starter",
    description: "300 credits per month, usable across every template.",
    priceUsdMonthly: 9,
    priceUsdYearly: 90,
    limit: { kind: "monthly", runs: 300 },
  },
  pro: {
    tier: "pro",
    name: "Pro",
    description: "1,200 credits per month, usable across every template.",
    priceUsdMonthly: 29,
    priceUsdYearly: 290,
    limit: { kind: "monthly", runs: 1200 },
  },
  elite: {
    tier: "elite",
    name: "Elite",
    description: "4,000 credits per month, with priority queue.",
    priceUsdMonthly: 79,
    priceUsdYearly: 790,
    limit: { kind: "monthly", runs: 4000 },
  },
  enterprise: {
    tier: "enterprise",
    name: "Enterprise",
    description: "25,000 credits per month, built for teams and high-volume use.",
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
 * Variant ids read from env, per paid tier. Kept out of PLANS itself so PLANS stays a
 * static, importable-anywhere constant that never depends on env being loaded first.
 * Returns null for either interval that isn't configured yet, and null outright for
 * "free", which is not sold through checkout.
 */
export function getPlanVariants(tier: MembershipTier): PlanVariants | null {
  if (tier === "free") return null;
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
  if (tier === "elite") {
    return {
      month: env.LEMONSQUEEZY_ELITE_MONTHLY_VARIANT_ID ?? null,
      year: env.LEMONSQUEEZY_ELITE_YEARLY_VARIANT_ID ?? null,
    };
  }
  // enterprise
  return {
    month: env.LEMONSQUEEZY_ENTERPRISE_MONTHLY_VARIANT_ID ?? null,
    year: env.LEMONSQUEEZY_ENTERPRISE_YEARLY_VARIANT_ID ?? null,
  };
}
