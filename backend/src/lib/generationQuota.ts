import { and, eq, sql } from "drizzle-orm";
import { db, generationHistory, type MembershipTier } from "../db";
import { getPlan } from "../config/plans";
import { HttpError } from "./http";
import { getTokenBalance, refundGeneration } from "./tokenWallet";

const STALE_PENDING_MINUTES = 10;

/**
 * A `pending` row left behind by a crashed or timed-out request must never permanently block
 * that user, especially on the free tier, where the unique index allows only one active row
 * per account for life. Called at the start of every /api/generate request.
 *
 * Marking the rows failed and refunding their credits happen in ONE transaction, and the rows
 * to fail are picked by the UPDATE itself (RETURNING). Previously the rows were selected first,
 * updated second and refunded third, in separate steps. A crash between the second and third
 * left rows that were no longer pending and credits that were never refunded, and nothing
 * would ever look at them again. Now either everything commits or nothing does, and a second
 * caller running at the same moment finds no pending rows left to fail.
 *
 * refundGeneration is a safe no-op for free-tier rows, which never draw credits, and it is
 * idempotent per draw, so calling it for every failed row is always correct.
 */
export async function failStalePendingRuns(userId: string): Promise<void> {
  await db.transaction(async (tx: any) => {
    const failed: Array<{ id: string }> = await tx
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
      )
      .returning({ id: generationHistory.id });

    for (const row of failed) {
      await refundGeneration(row.id, tx);
    }
  });
}

/**
 * Throws when the account doesn't have enough credits for this run.
 *
 * The free tier is untouched here: it is enforced entirely by
 * generation_history_one_free_per_user_uidx at the database level.
 *
 * For every paid tier this checks the wallet balance (lib/tokenWallet.ts). It only CHECKS: it
 * does not deduct anything. routes/generate.ts deducts with consumeTokens() after the pending
 * row exists and before the model is called, using the same runCost checked here.
 */
export async function assertWithinPlanLimit(
  userId: string,
  tier: MembershipTier,
  runCost: number,
): Promise<void> {
  const plan = getPlan(tier);
  if (plan.limit.kind !== "monthly") {
    return; // free tier, enforced by the unique index instead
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
