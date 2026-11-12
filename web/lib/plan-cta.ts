import type { AuthUser } from "@/lib/api/types";

/**
 * The words on the header upgrade pill, or null when there is nothing to offer.
 *
 *   free, starter             "Upgrade to Pro"
 *   credits low or used up    "Get more credits"
 *   pro, elite (credits ok)   "Upgrade plan"
 *   enterprise (credits ok)   no pill: there is no higher plan
 *
 * credits.level comes from the server (/api/auth/me), so the 10% threshold lives in one place.
 */
export function upgradeLabel(user: Pick<AuthUser, "tier" | "credits">): string | null {
  if (user.tier === "free" || user.tier === "starter") return "Upgrade to Pro";
  const level = user.credits?.level ?? "ok";
  if (level === "low" || level === "exhausted") return "Get more credits";
  if (user.tier === "enterprise") return null;
  return "Upgrade plan";
}
