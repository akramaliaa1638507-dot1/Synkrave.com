import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { subscriptions, subscriptionStatus, tokenGrants, users, type BillingInterval, type MembershipTier, type SubscriptionStatus } from "../db";
import { TIER_ORDER, getPlan, getPlanPrices, tierRank } from "../config/plans";
import { grantTokens } from "./tokenWallet";

/**
 * Everything the Paddle webhook does to the database lives here, so routes/webhooks.ts
 * only has to verify, dedupe and dispatch. Every function takes the `tx` of the transaction
 * the webhook opened, so the subscription row, the tier change and the token grant for one
 * event commit together or not at all.
 *
 * Rules this file enforces:
 * - The tier comes from the subscription's price id (mapped from the env price ids), never
 *   from checkout custom_data. custom_data is only used to find which user a NEW subscription
 *   belongs to.
 * - users.tier is always recomputed from the user's subscription rows (syncUserTier), so event
 *   order does not matter and a late event for an old subscription cannot downgrade a user who
 *   has a newer one.
 * - Tokens are granted only on transaction.completed, once per transaction (token_grants
 *   has a unique index on (source, source_ref)). A yearly invoice grants 12 months of runs.
 *   Invoices with billing_reason "updated" (plan-change proration) grant nothing, otherwise
 *   up/downgrading repeatedly would mint a full allotment every time.
 * - A subscription event older than the stored one (by Paddle's updated_at) is ignored.
 *
 * Not verified against a live Paddle delivery. Field names follow their documented
 * payloads; confirm with a test-mode delivery before taking real payments.
 */

export const SUBSCRIPTION_STATE_EVENTS: ReadonlySet<string> = new Set(
  ["created", "activated", "updated", "trialing", "past_due", "paused", "resumed", "canceled"].map((e) => `subscription.${e}`),
);

/** Transactions that pay for a billing period. Plan-change and card-update ones grant nothing. */
const GRANTING_ORIGINS: ReadonlySet<string> = new Set(["web", "api", "subscription_recurring"]);

const PROVIDER = "paddle" as const;
const YEARLY_MULTIPLIER = 12;

interface PriceInfo {
  tier: MembershipTier;
  interval: BillingInterval;
}

/** Paddle price id to tier + billing interval, built from the env price ids. */
function priceLookup(): Map<string, PriceInfo> {
  const map = new Map<string, PriceInfo>();
  for (const tier of TIER_ORDER) {
    const prices = getPlanPrices(tier);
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

/**
 * Does this subscription currently entitle the user to its tier?
 * on_trial, active and past_due do (past_due is Paddle's payment-retry window).
 * cancelled does until its end date. expired, unpaid and paused do not.
 */
export function isEntitled(status: SubscriptionStatus, endsAt: Date | null, now: Date = new Date()): boolean {
  if (status === "on_trial" || status === "active" || status === "past_due") return true;
  if (status === "cancelled") return endsAt === null || endsAt.getTime() > now.getTime();
  return false;
}

/** The highest tier the user's subscriptions currently entitle them to, or null if none. */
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

/** Sets users.tier from the subscription rows. Writes nothing if the tier is already right. */
export async function syncUserTier(tx: any, userId: string): Promise<void> {
  const target = (await getEntitledTier(tx, userId)) ?? "free";
  await tx
    .update(users)
    .set({ tier: target })
    .where(and(eq(users.id, userId), ne(users.tier, target)));
}

/** Paddle's status, mapped to ours. A scheduled cancel stays entitled until it takes effect. */
function toStatus(status: unknown, cancelScheduled: boolean): SubscriptionStatus {
  if (status === "canceled") return "expired";
  if (cancelScheduled && (status === "active" || status === "trialing")) return "cancelled";
  if (status === "trialing") return "on_trial";
  const parsed = z.enum(subscriptionStatus.enumValues).safeParse(status);
  if (!parsed.success) throw new Error(`Unrecognized subscription status: ${String(status)}`);
  return parsed.data;
}

export async function applySubscriptionEvent(tx: any, payload: any): Promise<void> {
  const data = payload?.data;
  if (typeof data?.id !== "string") throw new Error("Subscription event has no data.id.");
  const subscriptionId: string = data.id;

  const [existing] = await tx
    .select({ userId: subscriptions.userId })
    .from(subscriptions)
    .where(and(eq(subscriptions.provider, PROVIDER), eq(subscriptions.providerSubscriptionId, subscriptionId)))
    .limit(1);

  // An existing row always keeps its user. custom_data only decides the owner of a new one.
  const customUserId = z.uuid().safeParse(data.custom_data?.user_id);
  const userId: string | undefined = existing?.userId ?? (customUserId.success ? customUserId.data : undefined);
  if (userId === undefined) throw new Error(`Subscription ${subscriptionId} has no known user.`);

  const [owner] = await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
  if (owner === undefined) {
    console.warn("[billing] subscription event for a deleted user, ignored", { subscriptionId });
    return;
  }

  const priceId = String(data.items?.[0]?.price?.id);
  const price = priceLookup().get(priceId);
  if (price === undefined) throw new Error(`Subscription ${subscriptionId} has a price id that is not configured: ${priceId}`);

  const providerUpdatedAt = toDate(data.updated_at);
  if (providerUpdatedAt === null) throw new Error(`Subscription ${subscriptionId} has no valid updated_at.`);

  const cancelScheduled = data.scheduled_change?.action === "cancel";
  const values = {
    providerCustomerId: String(data.customer_id),
    providerVariantId: priceId,
    tier: price.tier,
    status: toStatus(data.status, cancelScheduled),
    billingInterval: price.interval,
    cancelled: cancelScheduled || data.status === "canceled",
    trialEndsAt: data.status === "trialing" ? toDate(data.current_billing_period?.ends_at) : null,
    renewsAt: toDate(data.next_billed_at),
    endsAt: cancelScheduled ? toDate(data.scheduled_change.effective_at) : toDate(data.canceled_at),
    providerUpdatedAt,
  };

  await tx
    .insert(subscriptions)
    .values({ userId, provider: PROVIDER, providerSubscriptionId: subscriptionId, ...values })
    .onConflictDoUpdate({
      target: [subscriptions.provider, subscriptions.providerSubscriptionId],
      set: { ...values, updatedAt: new Date() },
      // Out-of-order delivery: an older event never overwrites a newer one.
      setWhere: sql`${subscriptions.providerUpdatedAt} <= excluded.provider_updated_at`,
    });

  await syncUserTier(tx, userId);
}

/** transaction.completed: the only event that grants tokens. */
export async function applyTransactionCompleted(tx: any, payload: any): Promise<void> {
  const data = payload?.data;
  if (typeof data?.id !== "string") throw new Error("Transaction event has no data.id.");
  if (!data.subscription_id || (data.origin !== "subscription_update" && !GRANTING_ORIGINS.has(data.origin))) return;
  const subscriptionId = String(data.subscription_id);
  const where = and(eq(subscriptions.provider, PROVIDER), eq(subscriptions.providerSubscriptionId, subscriptionId));

  const [subscription] = await tx.select({ userId: subscriptions.userId }).from(subscriptions).where(where).limit(1);
  // May arrive before subscription.created. Throwing returns 500, so Paddle retries.
  if (subscription === undefined) throw new Error(`Payment ${data.id} arrived before subscription ${subscriptionId} was recorded.`);

  // A plan change grants only the difference, prorated. The removed plan has quantity -1.
  const isPlanChange = data.origin === "subscription_update";
  let credits = 0;
  for (const item of isPlanChange ? data.items : data.items.slice(0, 1)) {
    const price = priceLookup().get(String(item?.price?.id));
    if (price === undefined) throw new Error(`Payment ${data.id} has a price id that is not configured.`);
    const runs = getPlan(price.tier).limit.runs * (price.interval === "year" ? YEARLY_MULTIPLIER : 1);
    credits += isPlanChange ? runs * Number(item.quantity) * Number(item.proration?.rate ?? 1) : runs;
  }
  const amount = Math.floor(credits);

  if (amount > 0) {
    await grantTokens({
      userId: subscription.userId,
      amount,
      source: "tier_allotment",
      sourceRef: `${PROVIDER}:transaction:${data.id}`,
      note: `payment ${data.id} - ${data.origin}`.slice(0, 300),
      tx,
    });
  }

  const total = Number(data.details?.totals?.grand_total);
  if (typeof data.currency_code === "string" && Number.isInteger(total) && total >= 0) {
    await tx.update(subscriptions).set({ lastPaymentCurrency: data.currency_code, lastPaymentAmountMinor: total }).where(where);
  }

  await syncUserTier(tx, subscription.userId);
}

/** A full refund or chargeback removes whatever is left of the credits that payment bought. */
export async function applyAdjustment(tx: any, payload: any): Promise<void> {
  const data = payload?.data;
  if (data?.action !== "refund" && data?.action !== "chargeback") return;
  if (data.status !== "approved" || data.type !== "full" || !data.transaction_id) return;
  await tx
    .update(tokenGrants)
    .set({ remaining: 0 })
    .where(and(eq(tokenGrants.source, "tier_allotment"), eq(tokenGrants.sourceRef, `${PROVIDER}:transaction:${data.transaction_id}`)));
}

/** Runs inside the webhook's transaction. Unknown events are accepted and ignored. */
export async function handlePaddleEvent(tx: any, eventType: string | undefined, payload: any): Promise<void> {
  if (eventType === "transaction.completed") {
    await applyTransactionCompleted(tx, payload);
    return;
  }
  if (eventType === "adjustment.created" || eventType === "adjustment.updated") {
    await applyAdjustment(tx, payload);
    return;
  }
  if (eventType !== undefined && SUBSCRIPTION_STATE_EVENTS.has(eventType)) await applySubscriptionEvent(tx, payload);
}
