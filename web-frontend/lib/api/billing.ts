import { apiFetch } from "@/lib/api/client";
import type { PublicPlan, Tier } from "@/lib/api/types";

/**
 * Written by hand from backend/src/routes/billing.ts. Keep in step with it.
 *   GET  /api/billing/plans     public list of every plan, in order
 *   POST /api/billing/checkout  { tier, interval } -> { url } of a Paddle checkout page
 */
export type SelfServeTier = Exclude<Tier, "free">;

export async function fetchPlans(signal?: AbortSignal): Promise<PublicPlan[]> {
  const data = await apiFetch<{ plans: PublicPlan[] }>("/api/billing/plans", { signal });
  return data.plans;
}

export type BillingInterval = "month" | "year";

export async function startCheckout(tier: SelfServeTier, interval: BillingInterval): Promise<string> {
  const data = await apiFetch<{ url: string }>("/api/billing/checkout", {
    method: "POST",
    body: { tier, interval },
  });
  return data.url;
}

export type UpgradeTier = "pro" | "elite";

export interface UpgradePreview {
  amount: string;
  credits: number;
}

export function previewUpgrade(tier: UpgradeTier): Promise<UpgradePreview> {
  return apiFetch<UpgradePreview>("/api/billing/change/preview", { method: "POST", body: { tier } });
}

export async function confirmUpgrade(tier: UpgradeTier): Promise<void> {
  await apiFetch<{ success: true }>("/api/billing/change", { method: "POST", body: { tier } });
}

export interface SubscriptionState {
  canCancel: boolean;
  endsAt: string | null;
}

export function fetchSubscription(signal?: AbortSignal): Promise<SubscriptionState> {
  return apiFetch<SubscriptionState>("/api/billing/subscription", { signal });
}

export async function cancelSubscription(): Promise<void> {
  await apiFetch<{ success: true }>("/api/billing/cancel", { method: "POST", body: {} });
}
