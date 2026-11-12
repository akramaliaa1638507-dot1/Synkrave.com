import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod/v4";
import {
  subscriptions,
  subscriptionStatus,
  users,
  type BillingInterval,
  type MembershipTier,
  type SubscriptionStatus,
} from "../db";
import { TIER_ORDER, getPlan, getPlanVariants, tierRank } from "../config/plans";
import { grantTokens } from "./tokenWallet";

/**
 * Everything the Lemon Squeezy webhook does to the database lives here, so routes/webhooks.ts
 * only has to verify, dedupe and dispatch. Every function takes the `tx` of the transaction
 * the webhook opened, so the subscription row, the tier change and the token grant for one
 * event commit together or not at all.
 *
 * Rules this file enforces:
 * - The tier comes from the subscription's variant id (mapped from the env variant ids), never
 *   from checkout custom_data. custom_data is only used to find which user a NEW subscription
 *   belongs to.
 * - users.tier is always recomputed from the user's subscription rows (syncUserTier), so event
 *   order does not matter and a late event for an old subscription cannot downgrade a user who
 *   has a newer one.
 * - Tokens are granted only on subscription_payment_success, once per invoice (token_grants
 *   has a unique index on (source, source_ref)). A yearly invoice grants 12 months of runs.
 *   Invoices with billing_reason "updated" (plan-change proration) grant nothing, otherwise
 *   up/downgrading repeatedly would mint a full allotment every time.
 * - A subscription event older than the stored one (by Lemon Squeezy's updated_at) is ignored.
 *
 * Not verified against a live Lemon Squeezy delivery. Field names follow their documented
 * payloads; confirm with a test-mode delivery before taking real payments.
 */

export const SUBSCRIPTION_STATE_EVENTS: ReadonlySet<string> = new Set([
  "subscription_created",
  "subscription_updated",
  "subscription_cancelled",
  "subscription_resumed",
  "subscription_expired",
  "subscription_paused",
  "subscription_unpaused",
]);

const PROVIDER = "lemonsqueezy" as const;
const YEARLY_MULTIPLIER = 12;

interface VariantInfo {
  tier: MembershipTier;
  interval: BillingInterval;
}

/** Variant id (as a string) to tier + billing interval, built from the env variant ids. */
function variantLookup(): Map<string, VariantInfo> {
  const map = new Map<string, VariantInfo>();
  for (const tier of TIER_ORDER) {
    const variants = getPlanVariants(tier);
    if (variants === null) continue;
    if (variants.month) map.set(variants.month, { tier, interval: "month" });
    if (variants.year) map.set(variants.year, { tier, interval: "year" });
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
 * on_trial, active and past_due do (past_due is Lemon Squeezy's payment-retry window).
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

/** subscription_created / _updated / _cancelled / _resumed / _expired / _paused / _unpaused. */
export async function applySubscriptionEvent(tx: any, payload: any): Promise<void> {
  const data = payload?.data;
  const attrs = data?.attributes;
  if (data?.id === undefined || data?.id === null || typeof attrs !== "object" || attrs === null) {
    throw new Error("Subscription event has no data.id or attributes.");
  }
  const subscriptionId = String(data.id);

  const [existing] = await tx
    .select({ userId: subscriptions.userId })
    .from(subscriptions)
    .where(and(eq(subscriptions.provider, PROVIDER), eq(subscriptions.providerSubscriptionId, subscriptionId)))
    .limit(1);

  // An existing row always keeps its user. custom_data only decides the owner of a new one.
  const customUserId = z.uuid().safeParse(payload?.meta?.custom_data?.user_id);
  const userId: string | undefined = existing?.userId ?? (customUserId.success ? customUserId.data : undefined);
  if (userId === undefined) {
    throw new Error(`Subscription ${subscriptionId} has no known user (missing custom_data.user_id).`);
  }

  const [owner] = await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
  if (owner === undefined) {
    // The account was deleted. Nothing to record, and retrying cannot help.
    console.warn("[billing] subscription event for a deleted user, ignored", { subscriptionId });
    return;
  }

  const variant = variantLookup().get(String(attrs.variant_id));
  if (variant === undefined) {
    throw new Error(`Subscription ${subscriptionId} has a variant id that is not configured: ${String(attrs.variant_id)}`);
  }

  const status = z.enum(subscriptionStatus.enumValues).safeParse(attrs.status);
  if (!status.success) {
    throw new Error(`Subscription ${subscriptionId} has an unrecognized status: ${String(attrs.status)}`);
  }

  const providerUpdatedAt = toDate(attrs.updated_at);
  if (providerUpdatedAt === null) {
    throw new Error(`Subscription ${subscriptionId} has no valid updated_at.`);
  }

  await tx
    .insert(subscriptions)
    .values({
      userId,
      provider: PROVIDER,
      providerCustomerId: String(attrs.customer_id),
      providerSubscriptionId: subscriptionId,
      providerVariantId: String(attrs.variant_id),
      tier: variant.tier,
      status: status.data,
      billingInterval: variant.interval,
      cancelled: attrs.cancelled === true,
      trialEndsAt: toDate(attrs.trial_ends_at),
      renewsAt: toDate(attrs.renews_at),
      endsAt: toDate(attrs.ends_at),
      providerUpdatedAt,
    })
    .onConflictDoUpdate({
      target: [subscriptions.provider, subscriptions.providerSubscriptionId],
      set: {
        providerCustomerId: String(attrs.customer_id),
        providerVariantId: String(attrs.variant_id),
        tier: variant.tier,
        status: status.data,
        billingInterval: variant.interval,
        cancelled: attrs.cancelled === true,
        trialEndsAt: toDate(attrs.trial_ends_at),
        renewsAt: toDate(attrs.renews_at),
        endsAt: toDate(attrs.ends_at),
        providerUpdatedAt,
        updatedAt: new Date(),
      },
      // Out-of-order delivery: an older event never overwrites a newer one.
      setWhere: sql`${subscriptions.providerUpdatedAt} <= excluded.provider_updated_at`,
    });

  await syncUserTier(tx, userId);
}

/** subscription_payment_success: the only event that grants tokens. */
export async function applyPaymentSuccess(tx: any, payload: any): Promise<void> {
  const data = payload?.data;
  const attrs = data?.attributes;
  const invoiceId = data?.id;
  const subscriptionId = attrs?.subscription_id;
  if (invoiceId === undefined || invoiceId === null || subscriptionId === undefined || subscriptionId === null) {
    throw new Error("Payment event has no invoice id or subscription_id.");
  }

  const [subscription] = await tx
    .select({
      userId: subscriptions.userId,
      tier: subscriptions.tier,
      billingInterval: subscriptions.billingInterval,
    })
    .from(subscriptions)
    .where(
      and(eq(subscriptions.provider, PROVIDER), eq(subscriptions.providerSubscriptionId, String(subscriptionId))),
    )
    .limit(1);

  if (subscription === undefined) {
    // Payment can arrive before subscription_created has been processed. Throwing makes the
    // webhook return 500, Lemon Squeezy retries, and the retry is reprocessed (not skipped).
    throw new Error(`Payment ${String(invoiceId)} arrived before subscription ${String(subscriptionId)} was recorded.`);
  }

  if (attrs.billing_reason === "updated") {
    // Proration charge from a plan change. No tokens: see the file comment.
    await syncUserTier(tx, subscription.userId);
    return;
  }

  const runs = getPlan(subscription.tier).limit.runs;
  const amount = subscription.billingInterval === "year" ? runs * YEARLY_MULTIPLIER : runs;

  await grantTokens({
    userId: subscription.userId,
    amount,
    source: "tier_allotment",
    sourceRef: `${PROVIDER}:invoice:${String(invoiceId)}`,
    note: `payment ${String(invoiceId)} - ${subscription.tier} ${subscription.billingInterval}ly`.slice(0, 300),
    tx,
  });

  const currency = typeof attrs.currency === "string" ? attrs.currency.toUpperCase() : null;
  const total = Number.isInteger(attrs.total) && attrs.total >= 0 ? (attrs.total as number) : null;
  if (currency !== null && /^[A-Z]{3}$/.test(currency) && total !== null) {
    await tx
      .update(subscriptions)
      .set({ lastPaymentCurrency: currency, lastPaymentAmountMinor: total })
      .where(
        and(eq(subscriptions.provider, PROVIDER), eq(subscriptions.providerSubscriptionId, String(subscriptionId))),
      );
  }

  await syncUserTier(tx, subscription.userId);
}

/** Runs inside the webhook's transaction. Unknown events are accepted and ignored. */
export async function handleLemonSqueezyEvent(tx: any, eventName: string | undefined, payload: any): Promise<void> {
  if (eventName === "subscription_payment_success") {
    await applyPaymentSuccess(tx, payload);
    return;
  }
  if (eventName !== undefined && SUBSCRIPTION_STATE_EVENTS.has(eventName)) {
    await applySubscriptionEvent(tx, payload);
  }
}
