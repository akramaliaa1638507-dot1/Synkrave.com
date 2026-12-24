"use client";

import { ArrowLeft, Check, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useCheckout, usePlans } from "@/hooks/use-plans";
import { ApiError, isTransient } from "@/lib/api/client";
import type { SelfServeTier } from "@/lib/api/billing";
import { describeApiError } from "@/lib/api/describe-error";
import type { AuthUser, PublicPlan } from "@/lib/api/types";

/** Every paid plan is sold through the same Upgrade flow. Only the free plan has no button. */
function selfServeTier(plan: PublicPlan): SelfServeTier | null {
  return plan.tier === "free" ? null : plan.tier;
}

/** Only things the app really does. Add a line here after the feature exists, not before. */
function features(plan: PublicPlan): string[] {
  const credits =
    plan.tier === "free"
      ? "1 free blueprint, one time"
      : plan.tier === "enterprise"
        ? "Custom credits for teams and high-volume use"
        : `${plan.limit.runs.toLocaleString("en-US")} credits per month`;
  return [
    credits,
    "All templates",
    ...(plan.models?.length ? [`Models: ${plan.models.join(", ")}`] : []),
    ...(plan.tier === "free" ? [] : ["Build from photos"]),
    ...(plan.tier === "elite" ? ["25% more from each credit on edits, fixes and photo reading"] : []),
  ];
}

function checkoutMessage(error: unknown): string {
  // While a plan has no store item set on the server, checkout answers 503 billing_not_configured.
  // That is expected, not a fault, so it gets a friendly sentence instead of the generic 5xx one.
  if (error instanceof ApiError && error.code === "billing_not_configured") {
    return "Almost there. This plan can't be bought yet. Please check back soon.";
  }
  return `Couldn't start checkout. ${describeApiError(error)}`;
}

/**
 * Pricing and upgrade, ported from mobile-app/app/plans.tsx. Reads GET /api/billing/plans; Upgrade
 * calls POST /api/billing/checkout and sends this tab to the payment page. It is month-by-month
 * only, as on the old screen.
 */
export function PlansScreen({ user }: { user: AuthUser }) {
  const plans = usePlans();
  const checkout = useCheckout();

  return (
    <div className="flex flex-col gap-5 pb-10">
      <div className="flex items-center gap-3">
        <Link
          href="/"
          aria-label="Back"
          className="flex size-10 shrink-0 items-center justify-center rounded-md outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft aria-hidden="true" className="size-[22px]" />
        </Link>
        <h1 className="text-[22px] font-bold tracking-tight">Plans</h1>
      </div>

      {plans.isPending && (
        <div className="flex justify-center py-6" aria-busy="true">
          <LoaderCircle aria-hidden="true" className="size-6 animate-spin text-brand" />
        </div>
      )}

      {plans.isError && plans.data === undefined && (
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
          <p className="text-sm text-destructive">Couldn&apos;t load plans. {describeApiError(plans.error)}</p>
          {isTransient(plans.error) && (
            <Button onClick={() => void plans.refetch()} disabled={plans.isFetching}>
              Try again
            </Button>
          )}
        </div>
      )}

      {plans.data !== undefined && (
        <div className="flex flex-col gap-3.5 md:grid md:grid-cols-2">
          {plans.data.map((plan) => {
            const isCurrent = plan.tier === user.tier;
            const tier = selfServeTier(plan);
            const busy = checkout.isPending && checkout.variables === tier;
            return (
              <section key={plan.tier} className="flex flex-col gap-1.5 rounded-2xl border bg-card p-[18px]">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold">{plan.name}</h2>
                  {isCurrent && (
                    <span className="rounded-full border border-brand px-2 py-0.5 text-[11px] font-semibold text-brand">CURRENT</span>
                  )}
                </div>
                <p className="mt-1 text-2xl font-bold">
                  {plan.tier === "enterprise" ? "Contact sales" : plan.priceUsdMonthly === 0 ? "$0" : `$${plan.priceUsdMonthly}/mo`}
                </p>
                <ul className="mt-2 flex flex-col gap-2 text-sm">
                  {features(plan).map((feature) => (
                    <li key={feature} className="flex gap-2">
                      <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand" />
                      {feature}
                    </li>
                  ))}
                </ul>
                {plan.tier === "enterprise" && !isCurrent && (
                  <a
                    href={`mailto:hello@synkrave.com?subject=Enterprise%20plan`}
                    className="mt-2.5 inline-flex h-11 items-center justify-center rounded-md border text-sm font-semibold"
                  >
                    Contact sales
                  </a>
                )}
                {!isCurrent && tier !== null && plan.tier !== "enterprise" && (
                  <Button onClick={() => checkout.mutate(tier)} disabled={checkout.isPending} className="mt-2.5 h-11">
                    {busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
                    Upgrade
                  </Button>
                )}
              </section>
            );
          })}
          <p className="px-2 text-center text-xs leading-[17px] text-muted-foreground md:col-span-2">
            Each generation or edit uses credits based on its size.
          </p>
        </div>
      )}

      {checkout.isError && (
        <p role="status" className="text-sm text-destructive">
          {checkoutMessage(checkout.error)}
        </p>
      )}
    </div>
  );
}
