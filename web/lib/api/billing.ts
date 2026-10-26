import { apiFetch } from "@/lib/api/client";
import type { PublicPlan, Tier } from "@/lib/api/types";

/**
 * Written by hand from backend/src/routes/billing.ts. Keep in step with it.
 *   GET  /api/billing/plans     public list of every plan, in order
 *   POST /api/billing/checkout  { tier, interval } -> { url } of a Lemon Squeezy checkout page
 */
export type SelfServeTier = Exclude<Tier, "free">;

export async function fetchPlans(signal?: AbortSignal): Promise<PublicPlan[]> {
  const data = await apiFetch<{ plans: PublicPlan[] }>("/api/billing/plans", { signal });
  return data.plans;
}

export async function startCheckout(tier: SelfServeTier): Promise<string> {
  const data = await apiFetch<{ url: string }>("/api/billing/checkout", {
    method: "POST",
    body: { tier, interval: "month" },
  });
  return data.url;
}
