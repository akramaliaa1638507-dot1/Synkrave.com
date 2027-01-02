import { and, asc, eq, gt, lt, sql } from "drizzle-orm";
import { db } from "../db";
import { buildChargeDraws, buildCharges, type BuildChargeRow } from "../db/schema/build-charges";
import { buildJobs } from "../db/schema/build-jobs";
import { tokenGrants } from "../db/schema";
import { ELITE_MARGIN_MULTIPLIER, PROFIT_MARGIN_MULTIPLIER, getUsdPerCreditForTier } from "../lib/edit-pricing";
import { InsufficientTokensError, getTokenBalance } from "../lib/tokenWallet";
import type { CreditPricing } from "./build-pricing";
import { ceilingCredits, planDrawReturn, planSettlement, type ChargeKind, type JobOutcome } from "./charge-math";
import { editCostCapMicroUsd } from "./edit-limits";
import { jobCostCapMicroUsd } from "./limits";

/**
 * Database side of charging for builds and chat fixes (phase 19, part 2): reserve credits, then settle or
 * refund them. The arithmetic is in charge-math.ts (pure, tested). Every function here is one transaction, and
 * every transaction locks the rows it changes (SELECT ... FOR UPDATE), the same way lib/tokenWallet.ts does, so
 * two requests for the same person or the same charge cannot interleave.
 *
 * Settling is IDEMPOTENT: only a charge that is still "reserved" moves, so a retried Inngest step or a second
 * reconcile cannot return credits twice.
 *
 * Credits go back to the exact grants they came from. Unused reserve is returned WITHOUT extending the grant's
 * expiry (otherwise any trivial build would keep credits alive for ever); a full refund after a failure DOES
 * extend it by 7 days, the same rule as today's generation refunds.
 *
 * Not run by the assistant (no database in its environment). tests/db/build-charges.test.ts runs it against
 * PGlite in CI. If that fails, it is the first thing to look at.
 */

// The db export is loosely typed (a Proxy typed as any, db/client.ts), so a transaction handle is too.
// This is the same approach as lib/tokenWallet.ts.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Tx = any;

const REFUND_EXTENSION_DAYS = 7;
/** A fix charge still reserved after this long means the request died. It is refunded by reconcile. */
const STALE_FIX_CHARGE_MS = 15 * 60 * 1000;

export function pricingFor(tier: Parameters<typeof getUsdPerCreditForTier>[0]): CreditPricing {
  return { margin: tier === "elite" ? ELITE_MARGIN_MULTIPLIER : PROFIT_MARGIN_MULTIPLIER, usdPerCredit: getUsdPerCreditForTier(tier) };
}

export function ceilingFor(kind: ChargeKind, pricing: CreditPricing, modelId?: string): number {
  return ceilingCredits(kind === "build" ? jobCostCapMicroUsd(process.env, modelId) : editCostCapMicroUsd(process.env, modelId), pricing);
}

/** True when the person has at least the ceiling in usable credits. A quick early answer; reserve is the real check. */
export async function canAfford(userId: string, credits: number): Promise<boolean> {
  return (await getTokenBalance(userId)) >= credits;
}

export interface ReserveInput {
  userId: string;
  jobId: string;
  kind: ChargeKind;
  credits: number;
  pricing: CreditPricing;
}

/** Takes `credits` from the person's oldest usable grants and records the charge. Throws InsufficientTokensError. */
export async function reserveCredits(input: ReserveInput): Promise<BuildChargeRow> {
  if (!Number.isInteger(input.credits) || input.credits <= 0) throw new Error("reserveCredits: credits must be a positive whole number");
  return db.transaction(async (tx: Tx) => {
    const grants: Array<{ id: string; remaining: number }> = await tx
      .select({ id: tokenGrants.id, remaining: tokenGrants.remaining })
      .from(tokenGrants)
      .where(and(eq(tokenGrants.userId, input.userId), gt(tokenGrants.remaining, 0), gt(tokenGrants.expiresAt, sql`now()`)))
      .orderBy(asc(tokenGrants.grantedAt))
      .for("update");

    const available = grants.reduce((sum, g) => sum + g.remaining, 0);
    if (available < input.credits) throw new InsufficientTokensError(available, input.credits);

    const [charge]: BuildChargeRow[] = await tx
      .insert(buildCharges)
      .values({
        userId: input.userId,
        jobId: input.jobId,
        kind: input.kind,
        status: "reserved",
        reservedCredits: input.credits,
        usdPerCredit: input.pricing.usdPerCredit,
        margin: input.pricing.margin,
      })
      .returning();
    if (charge === undefined) throw new Error("reserveCredits: insert returned no row");

    let toDeduct = input.credits;
    for (const grant of grants) {
      if (toDeduct <= 0) break;
      const draw = Math.min(grant.remaining, toDeduct);
      await tx
        .update(tokenGrants)
        .set({ remaining: sql`${tokenGrants.remaining} - ${draw}` })
        .where(eq(tokenGrants.id, grant.id));
      await tx.insert(buildChargeDraws).values({ chargeId: charge.id, grantId: grant.id, amount: draw });
      toDeduct -= draw;
    }
    return charge;
  });
}

/** Decides one locked, still-reserved charge. Returns true when it moved. */
async function applySettlement(tx: Tx, charge: BuildChargeRow, outcome: JobOutcome, costMicroUsd: number): Promise<boolean> {
  const plan = planSettlement({
    reserved: charge.reservedCredits,
    outcome,
    costMicroUsd,
    pricing: { margin: charge.margin, usdPerCredit: charge.usdPerCredit },
  });
  if (plan.action === "wait") return false;

  if (plan.returned > 0) {
    const draws = await tx.select().from(buildChargeDraws).where(eq(buildChargeDraws.chargeId, charge.id)).for("update");
    const extend = plan.action === "refund_all";
    for (const piece of planDrawReturn(draws, plan.returned)) {
      await tx
        .update(tokenGrants)
        .set(
          extend
            ? {
                remaining: sql`case when ${tokenGrants.revokedAt} is null then least(${tokenGrants.remaining} + ${piece.credits}, ${tokenGrants.amount}) else ${tokenGrants.remaining} end`,
                expiresAt: sql`greatest(${tokenGrants.expiresAt}, now()) + make_interval(days => ${REFUND_EXTENSION_DAYS})`,
              }
            : {
                remaining: sql`case when ${tokenGrants.revokedAt} is null then least(${tokenGrants.remaining} + ${piece.credits}, ${tokenGrants.amount}) else ${tokenGrants.remaining} end`,
              },
        )
        .where(eq(tokenGrants.id, piece.grantId));
      await tx
        .update(buildChargeDraws)
        .set({ refundedAmount: sql`${buildChargeDraws.refundedAmount} + ${piece.credits}` })
        .where(eq(buildChargeDraws.id, piece.drawId));
    }
  }
  await tx
    .update(buildCharges)
    .set({ status: plan.action === "refund_all" ? "refunded" : "settled", chargedCredits: plan.charged, settledAt: new Date() })
    .where(eq(buildCharges.id, charge.id));
  return true;
}

async function lockReserved(tx: Tx, where: ReturnType<typeof and>): Promise<BuildChargeRow | undefined> {
  const [charge]: BuildChargeRow[] = await tx.select().from(buildCharges).where(where).for("update").limit(1);
  return charge !== undefined && charge.status === "reserved" ? charge : undefined;
}

/** Settles or refunds the charge of a build once the build has ended. No-op when there is no charge, or it is already decided, or the build is still going. */
export async function settleBuildCharge(jobId: string): Promise<boolean> {
  return db.transaction(async (tx: Tx) => {
    const charge = await lockReserved(tx, and(eq(buildCharges.jobId, jobId), eq(buildCharges.kind, "build")));
    if (charge === undefined) return false;
    const [job]: Array<{ status: string; costMicroUsd: number }> = await tx
      .select({ status: buildJobs.status, costMicroUsd: buildJobs.costMicroUsd })
      .from(buildJobs)
      .where(eq(buildJobs.id, jobId))
      .limit(1);
    if (job === undefined) return false;
    return applySettlement(tx, charge, job.status as JobOutcome, Number(job.costMicroUsd));
  });
}

/** Settles the charge of one chat fix attempt: completed keeps the real cost, failed refunds everything. */
export async function settleFixCharge(chargeId: string, outcome: "completed" | "failed", costMicroUsd: number): Promise<boolean> {
  return db.transaction(async (tx: Tx) => {
    const charge = await lockReserved(tx, and(eq(buildCharges.id, chargeId), eq(buildCharges.kind, "fix")));
    return charge === undefined ? false : applySettlement(tx, charge, outcome, costMicroUsd);
  });
}

/**
 * Self-healing for one person: settles every build charge whose build has ended (a step that failed to settle
 * at the time), and refunds fix charges left reserved by a request that died. Called when the person starts a
 * build or reads one. Returns how many charges it decided.
 */
export async function reconcileCharges(userId: string, now: Date = new Date()): Promise<number> {
  let decided = 0;
  const builds: Array<{ jobId: string }> = await db
    .select({ jobId: buildCharges.jobId })
    .from(buildCharges)
    .innerJoin(buildJobs, eq(buildJobs.id, buildCharges.jobId))
    .where(
      and(
        eq(buildCharges.userId, userId),
        eq(buildCharges.kind, "build"),
        eq(buildCharges.status, "reserved"),
        sql`${buildJobs.status} in ('completed', 'failed')`,
      ),
    );
  for (const row of builds) if (await settleBuildCharge(row.jobId)) decided += 1;

  const cutoff = new Date(now.getTime() - STALE_FIX_CHARGE_MS);
  const stale: Array<{ id: string }> = await db
    .select({ id: buildCharges.id })
    .from(buildCharges)
    .where(
      and(
        eq(buildCharges.userId, userId),
        eq(buildCharges.kind, "fix"),
        eq(buildCharges.status, "reserved"),
        lt(buildCharges.createdAt, cutoff),
      ),
    );
  for (const row of stale) if (await settleFixCharge(row.id, "failed", 0)) decided += 1;
  return decided;
}
