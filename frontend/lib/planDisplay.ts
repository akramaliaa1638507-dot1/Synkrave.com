import type { MembershipTier, Plan } from "./api";

export const TIER_GOLD = "#FBBF24";
/** Arbitrary design choices — not from an established brand palette. Adjust if one exists. */
export const TIER_ELITE_VIOLET = "#A78BFA";
export const TIER_ENTERPRISE_GRAPHITE_BLUE = "#64748B";

/**
 * One accent color per tier, used for avatar borders and tier badges wherever a user's
 * plan is shown (header.tsx's avatar, app/account.tsx's identity card). Kept in one place
 * so the two screens can never show a different color for the same tier.
 */
export function tierToneFor(
  tier: MembershipTier,
  colors: { mutedForeground: string; primary: string },
): string {
  const map: Record<MembershipTier, string> = {
    free: colors.mutedForeground,
    starter: colors.primary,
    pro: TIER_GOLD,
    elite: TIER_ELITE_VIOLET,
    enterprise: TIER_ENTERPRISE_GRAPHITE_BLUE,
  };
  return map[tier];
}

export function priceOf(plan: Plan): string {
  return plan.priceUsdMonthly === 0 ? "$0" : `$${plan.priceUsdMonthly} per month`;
}

/** 1200 -> "1,200". Done by hand so it never depends on the JS engine's Intl support. */
function withThousands(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * The allowance line shown under the plan price. Paid plans are described in credits
 * (a generation or an edit uses credits based on its size, so this is not a count of
 * blueprints). The Free plan is a one-time free blueprint.
 */
export function limitOf(plan: Plan): string {
  const { kind, runs } = plan.limit;
  if (kind === "lifetime") {
    return runs === 1 ? "1 free blueprint included" : `${runs} free blueprints included`;
  }
  return `${withThousands(runs)} credits per month`;
}
