import { desc, gte, sql } from "drizzle-orm";
import { aiBalanceTopups, db, editProposals, generationHistory, type AiBalanceTopupRow } from "../db";

/**
 * Estimated AI provider balance, shared by GET /admin/ai-balance and the low-balance email cron.
 * The provider has no balance API, so: latest top-up amount minus the cost we recorded since.
 * Cost = accepted generations (generation_history) + discarded edit previews (edit_proposals),
 * the same two sources as /admin/stats, so nothing is counted twice. Anything the provider
 * charges that we never recorded (for example helper chat) is missing, so it can read high.
 */

export const LOW_BALANCE_USD = 10;
export const LOW_BALANCE_DAYS = 7;

export function microToUsd(micro: number | null | undefined): number {
  return Math.round(((micro ?? 0) / 1_000_000) * 10_000) / 10_000;
}

async function costSince(since: Date): Promise<number> {
  const discarded = sql`(${editProposals.status} in ('rejected', 'stale', 'expired') or (${editProposals.status} = 'open' and ${editProposals.expiresAt} < now()))`;
  const [gen, prev] = await Promise.all([
    db
      .select({ micro: sql<number>`coalesce(sum(${generationHistory.costMicroUsd}), 0)::float8` })
      .from(generationHistory)
      .where(gte(generationHistory.createdAt, since)),
    db
      .select({ micro: sql<number>`coalesce(sum(${editProposals.costMicroUsd}) filter (where ${discarded}), 0)::float8` })
      .from(editProposals)
      .where(gte(editProposals.createdAt, since)),
  ]);
  return (gen[0]?.micro ?? 0) + (prev[0]?.micro ?? 0);
}

export type AiBalance =
  | { configured: false; spent7Usd: number; dailyRateUsd: number }
  | {
      configured: true;
      topUpId: string;
      topUpUsd: number;
      toppedUpAt: string;
      note: string | null;
      spentSinceUsd: number;
      remainingUsd: number;
      spent7Usd: number;
      dailyRateUsd: number;
      daysLeft: number | null;
      low: boolean;
      lowAlertSentAt: Date | null;
    };

export async function getAiBalance(): Promise<AiBalance> {
  const [latest]: AiBalanceTopupRow[] = await db.select().from(aiBalanceTopups).orderBy(desc(aiBalanceTopups.toppedUpAt)).limit(1);
  const spent7Micro = await costSince(new Date(Date.now() - 7 * 86_400_000));
  const spent7Usd = microToUsd(spent7Micro);
  const dailyRateUsd = spent7Usd / 7;
  if (!latest) return { configured: false, spent7Usd, dailyRateUsd };

  const spentMicro = await costSince(latest.toppedUpAt);
  const remainingUsd = microToUsd(latest.amountMicroUsd - spentMicro);
  const daysLeft = dailyRateUsd > 0 ? Math.max(0, Math.floor(remainingUsd / dailyRateUsd)) : null;
  return {
    configured: true,
    topUpId: latest.id,
    topUpUsd: microToUsd(latest.amountMicroUsd),
    toppedUpAt: latest.toppedUpAt.toISOString(),
    note: latest.note,
    spentSinceUsd: microToUsd(spentMicro),
    remainingUsd,
    spent7Usd,
    dailyRateUsd,
    daysLeft,
    low: remainingUsd < LOW_BALANCE_USD || (daysLeft !== null && daysLeft < LOW_BALANCE_DAYS),
    lowAlertSentAt: latest.lowAlertSentAt,
  };
}
