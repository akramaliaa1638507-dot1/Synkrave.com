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
  if (plan.tier === "enterprise") return `From $${plan.priceUsdMonthly} per month`;
  return plan.priceUsdMonthly === 0 ? "Free" : `$${plan.priceUsdMonthly} per month`;
}

export function limitOf(plan: Plan): string {
  const { kind, runs } = plan.limit;
  const noun = runs === 1 ? "blueprint" : "blueprints";
  return kind === "lifetime" ? `${runs} ${noun} for the life of your account` : `${runs} ${noun} per month`;
}
