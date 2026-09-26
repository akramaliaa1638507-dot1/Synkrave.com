import { and, eq, sql } from "drizzle-orm";
import { db, generationHistory, type MembershipTier } from "../db";
import { getPlan } from "../config/plans";
import { HttpError } from "./http";
import { getTokenBalance, refundGeneration } from "./tokenWallet";

const STALE_PENDING_MINUTES = 10;

/**
 * A `pending` row left behind by a crashed or timed-out request must never permanently block
 * that user — especially on the free tier, where the unique index allows only one active row
 * per account for life. Called at the start of every /api/generate request.
 *
 * For paid tiers, any run that had already drawn tokens (via consumeTokens, called elsewhere
 * in the generate flow) gets those tokens refunded via refundGeneration — a timeout should
 * never permanently cost a user tokens for a run that never actually completed.
 * refundGeneration is a safe no-op for free-tier rows, which never draw tokens in the first
 * place, so it can be called unconditionally here.
 */
export async function failStalePendingRuns(userId: string): Promise<void> {
  const staleRows = await db
    .select({ id: generationHistory.id })
    .from(generationHistory)
    .where(
      and(
        eq(generationHistory.userId, userId),
        eq(generationHistory.status, "pending"),
        sql`${generationHistory.createdAt} < now() - make_interval(mins => ${STALE_PENDING_MINUTES})`,
      ),
    );

  if (staleRows.length === 0) return;

  await db
    .update(generationHistory)
    .set({
      status: "failed",
      errorMessage: "Timed out before the AI engine responded.",
      completedAt: new Date(),
    })
    .where(
      and(
        eq(generationHistory.userId, userId),
        eq(generationHistory.status, "pending"),
        sql`${generationHistory.createdAt} < now() - make_interval(mins => ${STALE_PENDING_MINUTES})`,
      ),
    );

  for (const row of staleRows) {
    await refundGeneration(row.id);
  }
}

/**
 * Throws when the account doesn't have enough tokens for this run.
 *
 * Free tier is untouched by this rewrite — still enforced entirely by
 * generation_history_one_free_per_user_uidx at the database level, not by this function.
 *
 * For every paid tier, this now checks the token wallet balance (lib/tokenWallet.ts)
 * instead of the old monthly SUM() query. Important: this function only CHECKS balance —
 * it does not deduct anything. Actual deduction happens via consumeTokens(), which must be
 * called from routes/generate.ts after the pending row is inserted and before the model is
 * invoked, using the same runCost checked here.
 *
 * routes/generate.ts has not been reviewed in this project. If consumeTokens() isn't wired
 * in there, this function will correctly block users with zero balance, but successful runs
 * for users WITH balance will never actually deduct anything — tokens would be checked but
 * never spent. This needs to be verified against the actual generate.ts before this is
 * considered complete.
 */
export async function assertWithinPlanLimit(
  userId: string,
  tier: MembershipTier,
  runCost: number,
): Promise<void> {
  const plan = getPlan(tier);
  if (plan.limit.kind !== "monthly") {
    return; // free tier — enforced by the unique index instead
  }

  const balance = await getTokenBalance(userId);
  if (balance < runCost) {
    throw new HttpError(
      403,
      "plan_limit_reached",
      `You don't have enough tokens for this run. You have ${balance} left.`,
    );
  }
}
