import { and, eq, inArray, isNotNull, lt, lte, sql } from "drizzle-orm";
import { db, subscriptions, users } from "../db";
import { syncUserTier } from "./billing-sync";

/**
 * Daily safety net for Lemon Squeezy events that never arrived (or arrived and failed for good).
 *
 * The gap it closes: a cancelled subscription keeps working until its ends_at, and the
 * subscription_expired webhook is what flips the user back to free. Entitlement checks already
 * treat a lapsed cancelled subscription as ended (billing-sync.ts isEntitled), but users.tier is
 * a stored column and only changes when something syncs it. If the expired event is lost, the
 * person would keep a paid tier forever. This sweep finds those subscriptions, marks them
 * expired, and re-syncs each affected user's tier the same way the webhook would.
 *
 * Properties worth knowing:
 * - Idempotent. A swept subscription is no longer "cancelled", so the next run skips it. That
 *   also means a tier an admin comps afterwards is not wiped again by later runs.
 * - Safe against the real event. A late subscription_expired from Lemon Squeezy carries a newer
 *   updated_at than the stored row, so billing-sync applies it normally.
 * - Local only. It never calls Lemon Squeezy, so it cannot tell whether an "active" subscription
 *   was really cancelled or stopped paying. It only counts and warns about those (staleActive).
 * - It does not write to the admin audit log (that table needs a real admin as the actor). The
 *   run is logged to the function logs by routes/cron.ts instead.
 */

/** Wait this long after ends_at before sweeping, so the real webhook normally wins. */
const GRACE_MS = 2 * 60 * 60 * 1000;

/** An "active" subscription whose renewal date passed this long ago has missed an event. */
const STALE_ACTIVE_DAYS = 7;

export interface SweepResult {
  /** Cancelled subscriptions past their end date that were marked expired. */
  expired: number;
  /** Users whose tier was recomputed because of that. */
  usersChecked: number;
  /** Users whose tier actually changed. */
  tiersChanged: number;
  /** Active subscriptions whose renewal date is well in the past. Reported only, never changed. */
  staleActive: number;
}

export async function sweepLapsedSubscriptions(now: Date = new Date()): Promise<SweepResult> {
  const lapsedBefore = new Date(now.getTime() - GRACE_MS);
  const staleBefore = new Date(now.getTime() - STALE_ACTIVE_DAYS * 24 * 60 * 60 * 1000);

  return db.transaction(async (tx: any) => {
    const lapsed = await tx
      .update(subscriptions)
      .set({ status: "expired" })
      .where(
        and(
          eq(subscriptions.status, "cancelled"),
          isNotNull(subscriptions.endsAt),
          lte(subscriptions.endsAt, lapsedBefore),
        ),
      )
      .returning({ userId: subscriptions.userId });

    const userIdSet = new Set<string>();
    for (const row of lapsed) {
      userIdSet.add(String(row.userId));
    }
    const userIds: string[] = Array.from(userIdSet);

    let tiersChanged = 0;
    if (userIds.length > 0) {
      const before = await tx
        .select({ id: users.id, tier: users.tier })
        .from(users)
        .where(inArray(users.id, userIds));

      for (const userId of userIds) {
        await syncUserTier(tx, userId);
      }

      const after = await tx
        .select({ id: users.id, tier: users.tier })
        .from(users)
        .where(inArray(users.id, userIds));

      const beforeById = new Map(before.map((row: any) => [row.id, row.tier]));
      tiersChanged = after.filter((row: any) => beforeById.get(row.id) !== row.tier).length;
    }

    const [staleRow] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.status, "active"),
          isNotNull(subscriptions.renewsAt),
          lt(subscriptions.renewsAt, staleBefore),
        ),
      );

    return {
      expired: lapsed.length,
      usersChecked: userIds.length,
      tiersChanged,
      staleActive: staleRow?.count ?? 0,
    };
  });
}
