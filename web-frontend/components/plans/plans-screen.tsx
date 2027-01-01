"use client";

import { ArrowLeft, Check, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { UpgradeButton } from "@/components/plans/upgrade-button";
import { Button } from "@/components/ui/button";
import { useCheckout, usePlans } from "@/hooks/use-plans";
import { ApiError, isTransient } from "@/lib/api/client";
import type { BillingInterval, SelfServeTier } from "@/lib/api/billing";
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

const TAGLINES: Record<PublicPlan["tier"], string> = {
  free: "Try Synkrave with one blueprint.",
  starter: "For first ideas and small projects.",
  pro: "For people who build every week.",
  elite: "For heavy use.",
  enterprise: "For teams and high-volume use.",
};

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
 * calls POST /api/billing/checkout (monthly or yearly) and sends this tab to the payment page.
 */
export function PlansScreen({ user }: { user: AuthUser }) {
  const plans = usePlans();
  const checkout = useCheckout();
  const [interval, setBillingInterval] = useState<BillingInterval>("month");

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

      {user.tier === "free" && plans.data !== undefined && (
        <div role="group" aria-label="Billing period" className="flex gap-2">
          <Button
            variant={interval === "month" ? "default" : "outline"}
            aria-pressed={interval === "month"}
            onClick={() => setBillingInterval("month")}
          >
            Monthly
          </Button>
          <Button
            variant={interval === "year" ? "default" : "outline"}
            aria-pressed={interval === "year"}
            onClick={() => setBillingInterval("year")}
          >
            Yearly (12 months of credits at once)
          </Button>
        </div>
      )}

      {plans.data !== undefined && (
        <div className="flex flex-col gap-5 md:grid md:grid-cols-2">
          {plans.data.map((plan) => {
            const isCurrent = plan.tier === user.tier;
            const tier = selfServeTier(plan);
            const busy = checkout.isPending && checkout.variables?.tier === tier;
            const yearly = user.tier === "free" && interval === "year" ? plan.priceUsdYearly : null;
            return (
              <section
                key={plan.tier}
                className={`flex flex-col rounded-3xl border bg-card p-6 ${plan.tier === "pro" ? "border-2 border-brand" : ""}`}
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-4xl font-bold tracking-tight">{plan.name}</h2>
                  {isCurrent && (
                    <span className="rounded-full border border-brand px-2 py-0.5 text-[11px] font-semibold text-brand">CURRENT</span>
                  )}
                </div>
                <p className="mt-3 text-lg">
                  {plan.tier === "enterprise"
                    ? "Custom"
                    : plan.priceUsdMonthly === 0
                      ? "$0"
                      : yearly !== null
                        ? `$${yearly} / year`
                        : `$${plan.priceUsdMonthly} / month`}
                </p>
                <p className="mt-4 text-[15px] text-muted-foreground">{TAGLINES[plan.tier]}</p>
                <ul className="mt-8 mb-4 flex flex-col gap-4 text-[15px] leading-6">
                  {features(plan).map((feature) => (
                    <li key={feature} className="flex gap-2">
                      <Check aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-brand" />
                      {feature}
                    </li>
                  ))}
                </ul>
                {plan.tier === "enterprise" && !isCurrent && (
                  <a
                    href={`mailto:hello@synkrave.com?subject=Enterprise%20plan`}
                    className="mt-4 inline-flex h-12 items-center justify-center rounded-xl border text-base font-semibold"
                  >
                    Contact sales
                  </a>
                )}
                {user.tier !== "free" &&
                  (plan.tier === "pro" || plan.tier === "elite") &&
                  plan.priceUsdMonthly > user.plan.priceUsdMonthly && <UpgradeButton tier={plan.tier} name={plan.name} />}
                {user.tier === "free" && !isCurrent && tier !== null && plan.tier !== "enterprise" && (
                  <Button
                    onClick={() => checkout.mutate({ tier, interval })}
                    disabled={checkout.isPending}
                    className="mt-4 h-12 rounded-xl text-base"
                  >
                    {busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
                    Upgrade to {plan.name}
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
