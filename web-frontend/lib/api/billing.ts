import { apiFetch } from "@/lib/api/client";
import type { PublicPlan, Tier } from "@/lib/api/types";

/**
 * Written by hand from backend/src/routes/billing.ts. Keep in step with it.
 *   GET  /api/billing/plans     public list of every plan, in order
 *   POST /api/billing/checkout  { tier, interval } -> { url } of a Paddle checkout
 */
export type SelfServeTier = Exclude<Tier, "free">;

export async function fetchPlans(signal?: AbortSignal): Promise<PublicPlan[]> {
  const data = await apiFetch<{ plans: PublicPlan[] }>("/api/billing/plans", { signal });
  return data.plans;
}

export type Interval = "month" | "year";

export async function startCheckout(tier: SelfServeTier, interval: Interval): Promise<string> {
  const data = await apiFetch<{ url: string }>("/api/billing/checkout", {
    method: "POST",
    body: { tier, interval },
  });
  return data.url;
}

/** Paddle's customer portal: cancel, change card, invoices. */
export async function openPortal(): Promise<string> {
  const data = await apiFetch<{ url: string }>("/api/billing/portal", { method: "POST", body: {} });
  return data.url;
}
