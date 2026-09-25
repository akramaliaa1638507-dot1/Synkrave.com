import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { db, generationHistory, type MembershipTier } from "../db";
import { getPlan } from "../config/plans";
import { HttpError } from "./http";

const STALE_PENDING_MINUTES = 10;

/**
 * A `pending` row left behind by a crashed or timed-out request must never permanently block
 * that user — especially on the free tier, where the unique index allows only one active row
 * per account for life. Called at the start of every /api/generate request.
 */
export async function failStalePendingRuns(userId: string): Promise<void> {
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
}

/**
 * Throws when the account has already used its plan's limit for the current period.
 *
 * The free tier is enforced by the database instead: `generation_history_one_free_per_user_uidx`
 * (a partial unique index) rejects a second pending/completed free-tier row outright, and
 * routes/generate.ts turns that unique-violation into the same plan_limit_reached error. This
 * function only needs to handle the monthly-limit tiers, where "how many rows this month" has
 * no single-row constraint to lean on.
 */
export async function assertWithinPlanLimit(
  userId: string,
  tier: MembershipTier,
  runCost: number,
): Promise<void> {
  const plan = getPlan(tier);
  if (plan.limit.kind !== "monthly") {
    return;
  }

  const [row] = await db
    .select({ used: sql<number>`coalesce(sum(${generationHistory.runCost}), 0)` })
    .from(generationHistory)
    .where(
      and(
        eq(generationHistory.userId, userId),
        inArray(generationHistory.status, ["pending", "completed"]),
        gte(generationHistory.createdAt, sql`date_trunc('month', now())`),
      ),
    );

  const used = row?.used ?? 0;
  if (used + runCost > plan.limit.runs) {
    throw new HttpError(
      403,
      "plan_limit_reached",
      `You've used your ${plan.name} plan's ${plan.limit.runs} runs for this month.`,
    );
  }
}
