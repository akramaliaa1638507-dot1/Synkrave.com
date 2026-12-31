import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod/v4";
import {
  subscriptions,
  tokenGrants,
  users,
  webhookEvents,
  type BillingInterval,
  type MembershipTier,
  type SubscriptionStatus,
} from "../db";
import { TIER_ORDER, getPlan, getPlanVariants, tierRank } from "../config/plans";
import { upgradeCredits } from "./plan-change";
import { grantTokens } from "./tokenWallet";

/**
 * Everything the Paddle webhook does to the database. Every function takes the `tx` of the
 * webhook's transaction, so one event's changes commit together or not at all.
 *
 * - The tier comes from the price id (mapped from the env price ids), never from custom_data.
 *   custom_data.user_id is written by our own server when it creates the transaction.
 * - users.tier is recomputed from the subscription rows, so event order does not matter.
 * - Credits are granted only on transaction.completed, once per transaction. A yearly payment
 *   grants 12 months. An upgrade grants the difference for the rest of the period (plan-change.ts).
 * - An approved full refund or chargeback removes the unused credits of that transaction.
 *
 * Not verified against a live or sandbox Paddle delivery.
 */

const PROVIDER = "paddle" as const;
const YEARLY_MULTIPLIER = 12;
/** Transaction origins that are a payment for a plan period. */
const GRANT_ORIGINS = new Set(["web", "api", "subscription_recurring"]);
const STATUS: Record<string, SubscriptionStatus> = {
  trialing: "on_trial",
  active: "active",
  past_due: "past_due",
  paused: "paused",
  canceled: "cancelled",
};

interface PriceInfo {
  tier: MembershipTier;
  interval: BillingInterval;
}

function priceLookup(): Map<string, PriceInfo> {
  const map = new Map<string, PriceInfo>();
  for (const tier of TIER_ORDER) {
    const prices = getPlanVariants(tier);
    if (prices === null) continue;
    if (prices.month) map.set(prices.month, { tier, interval: "month" });
    if (prices.year) map.set(prices.year, { tier, interval: "year" });
  }
  return map;
}

function toDate(value: unknown): Date | null {
  if (typeof value !== "string" || value === "") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function isEntitled(status: SubscriptionStatus, endsAt: Date | null, now: Date = new Date()): boolean {
  if (status === "on_trial" || status === "active" || status === "past_due") return true;
  if (status === "cancelled") return endsAt === null || endsAt.getTime() > now.getTime();
  return false;
}

export async function getEntitledTier(tx: any, userId: string): Promise<MembershipTier | null> {
  const rows: Array<{ tier: MembershipTier; status: SubscriptionStatus; endsAt: Date | null }> = await tx
    .select({ tier: subscriptions.tier, status: subscriptions.status, endsAt: subscriptions.endsAt })
    .from(subscriptions)
    .where(eq(subscriptions.userId, userId));

  let best: MembershipTier | null = null;
  for (const row of rows) {
    if (!isEntitled(row.status, row.endsAt)) continue;
    if (best === null || tierRank(row.tier) > tierRank(best)) best = row.tier;
  }
  return best;
}

export async function syncUserTier(tx: any, userId: string): Promise<void> {
  const target = (await getEntitledTier(tx, userId)) ?? "free";
  await tx
    .update(users)
    .set({ tier: target })
    .where(and(eq(users.id, userId), ne(users.tier, target)));
}

function priceOf(data: any): { id: string; info: PriceInfo } {
  const id = String(data?.items?.[0]?.price?.id);
  const info = priceLookup().get(id);
  if (info === undefined) throw new Error(`Price id is not configured: ${id}`);
  return { id, info };
}

/** The user who owns this event, or null when that account no longer exists. */
async function ownerOf(tx: any, data: any, subscriptionId: string): Promise<string | null> {
  const [existing] = await tx
    .select({ userId: subscriptions.userId })
    .from(subscriptions)
    .where(and(eq(subscriptions.provider, PROVIDER), eq(subscriptions.providerSubscriptionId, subscriptionId)))
    .limit(1);
  const custom = z.uuid().safeParse(data?.custom_data?.user_id);
  const userId: string | undefined = existing?.userId ?? (custom.success ? custom.data : undefined);
  if (userId === undefined) throw new Error(`Subscription ${subscriptionId} has no known user (missing custom_data.user_id).`);
  const [owner] = await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
  return owner === undefined ? null : userId;
}

async function applySubscription(tx: any, data: any): Promise<void> {
  const subscriptionId = String(data?.id);
  const userId = await ownerOf(tx, data, subscriptionId);
  if (userId === null) return;

  const price = priceOf(data);
  const status = STATUS[String(data.status)];
  if (status === undefined) throw new Error(`Subscription ${subscriptionId} has an unrecognized status: ${String(data.status)}`);
  const providerUpdatedAt = toDate(data.updated_at);
  if (providerUpdatedAt === null) throw new Error(`Subscription ${subscriptionId} has no valid updated_at.`);

  const cancelScheduled = data.scheduled_change?.action === "cancel";
  const values = {
    providerCustomerId: String(data.customer_id),
    providerVariantId: price.id,
    tier: price.info.tier,
    status,
    billingInterval: price.info.interval,
    cancelled: cancelScheduled || status === "cancelled",
    trialEndsAt: status === "on_trial" ? toDate(data.current_billing_period?.ends_at) : null,
    renewsAt: cancelScheduled ? null : toDate(data.next_billed_at),
    endsAt: cancelScheduled ? toDate(data.scheduled_change.effective_at) : toDate(data.canceled_at),
    providerUpdatedAt,
  };

  await tx
    .insert(subscriptions)
    .values({ userId, provider: PROVIDER, providerSubscriptionId: subscriptionId, ...values })
    .onConflictDoUpdate({
      target: [subscriptions.provider, subscriptions.providerSubscriptionId],
      set: { ...values, updatedAt: new Date() },
      setWhere: sql`${subscriptions.providerUpdatedAt} <= excluded.provider_updated_at`,
    });

  await syncUserTier(tx, userId);
}

/** True when an approved full refund for this transaction was already received. */
async function alreadyRefunded(tx: any, transactionId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: webhookEvents.id })
    .from(webhookEvents)
    .where(
      and(
        eq(webhookEvents.provider, PROVIDER),
        sql`${webhookEvents.payload}->'data'->>'transaction_id' = ${transactionId}`,
        sql`${webhookEvents.payload}->'data'->>'status' = 'approved'`,
        sql`${webhookEvents.payload}->'data'->>'type' = 'full'`,
        sql`${webhookEvents.payload}->'data'->>'action' in ('refund', 'chargeback')`,
      ),
    )
    .limit(1);
  return row !== undefined;
}

/** The extra credits for a plan upgrade the user started on the Plans screen. */
async function applyUpgrade(tx: any, data: any): Promise<void> {
  const [row] = await tx
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.provider, PROVIDER), eq(subscriptions.providerSubscriptionId, String(data.subscription_id))))
    .limit(1);
  // No mark: the change was made in the Paddle dashboard, so credits are handled by hand.
  if (!row?.upgradeToPriceId || !row.upgradeFromPriceId) return;

  const from = priceLookup().get(row.upgradeFromPriceId);
  const to = priceLookup().get(row.upgradeToPriceId);
  const line = data.details?.line_items?.find((item: any) => item.price_id === row.upgradeToPriceId);
  const rate = Number(line?.proration?.rate);
  if (!from || !to || !Number.isFinite(rate)) throw new Error(`Upgrade transaction ${String(data.id)} has no usable proration.`);

  const transactionId = String(data.id);
  if (!(await alreadyRefunded(tx, transactionId))) {
    await grantTokens({
      userId: row.userId,
      amount: upgradeCredits(from.tier, to.tier, to.interval, rate),
      source: "tier_allotment",
      sourceRef: `${PROVIDER}:txn:${transactionId}`,
      note: `upgrade ${transactionId} - ${from.tier} to ${to.tier}`,
      tx,
    });
  }
  await tx
    .update(subscriptions)
    .set({ upgradeFromPriceId: null, upgradeToPriceId: null, upgradeRequestedAt: null })
    .where(eq(subscriptions.id, row.id));
}

async function applyTransaction(tx: any, data: any): Promise<void> {
  if (typeof data?.subscription_id === "string" && data.origin === "subscription_update") return applyUpgrade(tx, data);
  const subscriptionId = data?.subscription_id;
  if (typeof subscriptionId !== "string" || !GRANT_ORIGINS.has(String(data.origin))) return;
  const total = Number(data.details?.totals?.grand_total);
  if (!(total > 0)) return;

  const userId = await ownerOf(tx, data, subscriptionId);
  if (userId === null) return;
  const { info } = priceOf(data);
  const transactionId = String(data.id);
  if (await alreadyRefunded(tx, transactionId)) return;

  const runs = getPlan(info.tier).limit.runs;
  await grantTokens({
    userId,
    amount: info.interval === "year" ? runs * YEARLY_MULTIPLIER : runs,
    source: "tier_allotment",
    sourceRef: `${PROVIDER}:txn:${transactionId}`,
    note: `payment ${transactionId} - ${info.tier} ${info.interval}ly`.slice(0, 300),
    tx,
  });

  const currency = String(data.currency_code ?? "").toUpperCase();
  if (/^[A-Z]{3}$/.test(currency) && Number.isSafeInteger(total)) {
    // Does nothing if the subscription row is not there yet. Only used for display.
    await tx
      .update(subscriptions)
      .set({ lastPaymentCurrency: currency, lastPaymentAmountMinor: total })
      .where(and(eq(subscriptions.provider, PROVIDER), eq(subscriptions.providerSubscriptionId, subscriptionId)));
  }
}

async function applyAdjustment(tx: any, data: any): Promise<void> {
  if ((data?.action !== "refund" && data?.action !== "chargeback") || data.status !== "approved") return;
  if (data.type !== "full") {
    console.warn("[billing] partial refund: adjust this person's credits by hand", { adjustmentId: data.id });
    return;
  }
  await tx
    .update(tokenGrants)
    .set({ remaining: 0, revokedAt: new Date() })
    .where(and(eq(tokenGrants.source, "tier_allotment"), eq(tokenGrants.sourceRef, `${PROVIDER}:txn:${String(data.transaction_id)}`)));
}

/** Runs inside the webhook's transaction. Unknown events are accepted and ignored. */
export async function handlePaddleEvent(tx: any, eventType: string | undefined, payload: any): Promise<void> {
  if (eventType === "transaction.completed") return applyTransaction(tx, payload?.data);
  if (eventType === "adjustment.created" || eventType === "adjustment.updated") return applyAdjustment(tx, payload?.data);
  if (eventType?.startsWith("subscription.")) return applySubscription(tx, payload?.data);
}
