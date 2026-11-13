import type { PublicPlan, Tier } from "@/lib/api/types";

/** Ported from mobile-app/lib/planDisplay.ts. */
export function priceOf(plan: PublicPlan): string {
  return plan.priceUsdMonthly === 0 ? "$0" : `$${plan.priceUsdMonthly} per month`;
}

/** 1200 -> "1,200". Done by hand so it never depends on the JS engine's Intl support. */
function withThousands(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * The allowance line under the plan price. Paid plans are described in credits (a generation or an
 * edit uses credits based on its size, so this is not a count of blueprints). Free is a one-time
 * free blueprint.
 */
export function limitOf(plan: PublicPlan): string {
  const { kind, runs } = plan.limit;
  if (kind === "lifetime") {
    return runs === 1 ? "1 free blueprint included" : `${runs} free blueprints included`;
  }
  return `${withThousands(runs)} credits per month`;
}

/** Border and text colour of the plan badge. One colour per plan, as on the old Account screen. */
export function tierBadgeClass(tier: Tier): string {
  switch (tier) {
    case "starter":
      return "border-brand text-brand";
    case "pro":
      return "border-warning text-warning";
    case "elite":
      return "border-[#a78bfa] text-[#a78bfa]";
    case "enterprise":
      return "border-[#64748b] text-[#64748b]";
    default:
      return "border-border text-muted-foreground";
  }
}
