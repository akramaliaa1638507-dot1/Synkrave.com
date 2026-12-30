import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { db, subscriptions, type MembershipTier } from "../db";
import { getPlan, getPlanVariants, tierRank } from "../config/plans";
import { getEnv } from "../config/env";
import { HttpError } from "./http";
import { paddleRequest } from "./paddle";

/**
 * A paid user moving to a higher plan, same billing interval. Paddle charges the difference for
 * the rest of the period at once, and the webhook grants the extra credits for that same share.
 * Downgrades and interval changes are handled by email: self-serve both ways would invite loops.
 */

const STALE_MS = 60 * 60 * 1000;

/** Extra credits for moving up with `rate` (0 to 1) of the billing period left. */
export function upgradeCredits(from: MembershipTier, to: MembershipTier, interval: "month" | "year", rate: number): number {
  const difference = getPlan(to).limit.runs - getPlan(from).limit.runs;
  const share = Math.min(Math.max(rate, 0), 1);
  return Math.max(0, Math.floor(difference * (interval === "year" ? 12 : 1) * share));
}

async function target(userId: string, tier: MembershipTier) {
  const rows = await db
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.userId, userId), eq(subscriptions.provider, "paddle"), eq(subscriptions.status, "active")));
  const current = rows.find((row: (typeof rows)[number]) => !row.cancelled);
  if (current === undefined) {
    throw new HttpError(409, "upgrade_unavailable", "Your subscription can't be changed right now. Email hello@synkrave.com.");
  }
  if (tierRank(tier) <= tierRank(current.tier)) {
    throw new HttpError(409, "upgrade_unavailable", "Choose a higher plan than your current one.");
  }
  const prices = getPlanVariants(tier);
  const priceId = current.billingInterval === "year" ? prices?.year : prices?.month;
  if (!priceId || !getEnv().PADDLE_API_KEY) {
    throw new HttpError(503, "billing_not_configured", "That plan can't be bought yet.");
  }
  return { current, priceId };
}

function changeBody(priceId: string) {
  return { items: [{ price_id: priceId, quantity: 1 }], proration_billing_mode: "prorated_immediately" };
}

export async function previewUpgrade(userId: string, tier: MembershipTier): Promise<{ amount: string; credits: number }> {
  const { current, priceId } = await target(userId, tier);
  const path = `/subscriptions/${encodeURIComponent(current.providerSubscriptionId)}/preview`;
  const result = await paddleRequest("PATCH", path, changeBody(priceId));
  const details = result.data?.immediate_transaction?.details;
  const line = details?.line_items?.find((item: any) => item.price_id === priceId);
  const total = Number(details?.totals?.grand_total);
  const currency = String(result.data?.currency_code ?? "");
  const rate = Number(line?.proration?.rate);
  if (!result.ok || !Number.isFinite(total) || !Number.isFinite(rate) || !/^[A-Z]{3}$/.test(currency)) {
    throw new HttpError(502, "checkout_unavailable", "Couldn't get the price for this change. Please try again.");
  }
  const format = new Intl.NumberFormat("en-US", { style: "currency", currency });
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
  return { amount: format.format(total / 10 ** digits), credits: upgradeCredits(current.tier, tier, current.billingInterval, rate) };
}

export async function confirmUpgrade(userId: string, tier: MembershipTier): Promise<void> {
  const { current, priceId } = await target(userId, tier);

  // Mark first, so the webhook knows what was upgraded and a double click can't charge twice.
  // An old mark is replaced only if the price never changed, which means that attempt did not happen.
  const marked = await db
    .update(subscriptions)
    .set({ upgradeFromPriceId: current.providerVariantId, upgradeToPriceId: priceId, upgradeRequestedAt: new Date() })
    .where(
      and(
        eq(subscriptions.id, current.id),
        or(
          isNull(subscriptions.upgradeToPriceId),
          and(
            lt(subscriptions.upgradeRequestedAt, new Date(Date.now() - STALE_MS)),
            sql`${subscriptions.upgradeFromPriceId} = ${subscriptions.providerVariantId}`,
          ),
        ),
      ),
    )
    .returning({ id: subscriptions.id });
  if (marked.length === 0) throw new HttpError(409, "upgrade_pending", "A plan change is already being processed.");

  const result = await paddleRequest("PATCH", `/subscriptions/${encodeURIComponent(current.providerSubscriptionId)}`, {
    ...changeBody(priceId),
    on_payment_failure: "prevent_change",
  });
  if (result.ok) return;

  if (result.status >= 400 && result.status < 500) {
    // Paddle said no, so nothing was charged: remove the mark.
    await db
      .update(subscriptions)
      .set({ upgradeFromPriceId: null, upgradeToPriceId: null, upgradeRequestedAt: null })
      .where(eq(subscriptions.id, current.id));
    throw new HttpError(402, "upgrade_failed", "The payment didn't go through. Your plan is unchanged.");
  }
  throw new HttpError(502, "upgrade_unknown", "We couldn't confirm the change. Check your plan in a few minutes before trying again.");
}
