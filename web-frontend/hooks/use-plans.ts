"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { fetchPlans, openPortal, startCheckout, type Interval, type SelfServeTier } from "@/lib/api/billing";
import type { PublicPlan } from "@/lib/api/types";

/** The plan list. It rarely changes (the server caches it for 5 minutes), so it is kept for 5 minutes too. */
export function usePlans() {
  return useQuery<PublicPlan[]>({
    queryKey: ["plans"],
    queryFn: ({ signal }) => fetchPlans(signal),
    staleTime: 5 * 60_000,
  });
}

/** Asks for a checkout address, then sends this tab there. Never retried: it must not start twice. */
export function useCheckout() {
  return useMutation({
    mutationFn: ({ tier, interval }: { tier: SelfServeTier; interval: Interval }) => startCheckout(tier, interval),
    onSuccess: (url) => {
      // Only a normal https address is followed. The server builds it, this is a seatbelt.
      if (url.startsWith("https://")) window.location.assign(url);
    },
  });
}

export function usePortal() {
  return useMutation({
    mutationFn: openPortal,
    onSuccess: (url) => {
      if (url.startsWith("https://")) window.location.assign(url);
    },
  });
}
