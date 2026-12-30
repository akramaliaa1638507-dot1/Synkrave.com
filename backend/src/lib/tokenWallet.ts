import { and, asc, eq, gt, sql } from "drizzle-orm";
import { db, generationTokenDraws, tokenGrants, type TokenGrantSource } from "../db";

const REFUND_EXTENSION_DAYS = 7;
const GRANT_EXPIRY_DAYS = 365;

export function grantExpiryFromNow(): Date {
  return new Date(Date.now() + GRANT_EXPIRY_DAYS * 24 * 60 * 60 * 1000);
}

/**
 * Creates a new token grant. Each grant gets its own independent 365-day expiry from the
 * moment it's issued — grants are never merged or reset into each other.
 *
 * source: "tier_allotment" must ONLY be called from a verified Paddle webhook event
 * (routes/webhooks.ts -> lib/billing-sync.ts), once per paid invoice — never from an admin
 * manually editing a user's tier via routes/admin.ts. That separation is deliberate: admin
 * tier edits must never mint free tokens.
 *
 * `tx` is optional. Pass the transaction from db.transaction(...) when the grant must
 * commit or roll back together with other writes (the admin credit grant does this so the
 * grant and its audit row can never be saved without each other). Without it, the grant is
 * written on its own, exactly as before.
 */
export async function grantTokens(params: {
  userId: string;
  amount: number;
  source: TokenGrantSource;
  note?: string;
  /**
   * Idempotency key. When set, a second grant with the same source + sourceRef is silently
   * skipped (unique index token_grants_source_ref_uidx) and this returns false.
   */
  sourceRef?: string;
  // `tx` comes from db.transaction(...). The db export is loosely typed, so it is too.
  tx?: any;
}): Promise<boolean> {
  if (params.amount <= 0) return false;
  const executor = params.tx ?? db;
  const insert = executor.insert(tokenGrants).values({
    userId: params.userId,
    source: params.source,
    amount: params.amount,
    remaining: params.amount,
    expiresAt: grantExpiryFromNow(),
    note: params.note ?? null,
    sourceRef: params.sourceRef ?? null,
  });
  const rows: Array<{ id: string }> = params.sourceRef
    ? await insert.onConflictDoNothing().returning({ id: tokenGrants.id })
    : await insert.returning({ id: tokenGrants.id });
  return rows.length > 0;
}

/** Current spendable balance: sum of remaining tokens across all non-expired, non-empty grants. */
export async function getTokenBalance(userId: string): Promise<number> {
  const [row] = await db
    .select({ balance: sql<number>`coalesce(sum(${tokenGrants.remaining}), 0)` })
    .from(tokenGrants)
    .where(and(eq(tokenGrants.userId, userId), gt(tokenGrants.expiresAt, sql`now()`), gt(tokenGrants.remaining, 0)));
  return Number(row?.balance ?? 0);
}

export class InsufficientTokensError extends Error {
  constructor(
    public readonly available: number,
    public readonly required: number,
  ) {
    super(`Insufficient tokens: have ${available}, need ${required}.`);
    this.name = "InsufficientTokensError";
  }
}

/**
 * Atomically deducts `cost` tokens from a user's oldest non-expired grants first (FIFO),
 * recording exactly which grants were drawn from and how much, in generation_token_draws.
 *
 * SELECT ... FOR UPDATE row-locks the candidate grants for the transaction's duration, so
 * two concurrent requests for the same user cannot both read "3 tokens left" on the same
 * grant and both proceed to spend it — this is the race condition a naive balance check
 * followed by a separate update would be vulnerable to.
 *
 * Throws InsufficientTokensError if total available across non-expired grants is less than
 * cost — nothing is deducted in that case. Caller (generationQuota.ts) should have already
 * checked balance via assertWithinPlanLimit before calling this, but this function is the
 * one that actually enforces it atomically at the moment of spend.
 */
export async function consumeTokens(userId: string, generationId: string, cost: number): Promise<void> {
  if (cost <= 0) return;

  await db.transaction(async (tx: any) => {
    const grants = await tx
      .select({ id: tokenGrants.id, remaining: tokenGrants.remaining })
      .from(tokenGrants)
      .where(and(eq(tokenGrants.userId, userId), gt(tokenGrants.remaining, 0), gt(tokenGrants.expiresAt, sql`now()`)))
      .orderBy(asc(tokenGrants.grantedAt))
      .for("update");

    const available = grants.reduce((sum: number, g: { remaining: number }) => sum + g.remaining, 0);
    if (available < cost) {
      throw new InsufficientTokensError(available, cost);
    }

    let toDeduct = cost;
    for (const grant of grants) {
      if (toDeduct <= 0) break;
      const draw = Math.min(grant.remaining, toDeduct);

      await tx
        .update(tokenGrants)
        .set({ remaining: sql`${tokenGrants.remaining} - ${draw}` })
        .where(eq(tokenGrants.id, grant.id));

      await tx.insert(generationTokenDraws).values({
        generationId,
        grantId: grant.id,
        amount: draw,
      });

      toDeduct -= draw;
    }
  });
}

/**
 * Refunds every un-refunded token a generation drew, crediting each amount back to the
 * exact grant it came from — never a different or newer grant, which would let a refund
 * quietly extend a token's effective life beyond the agreed policy.
 *
 * Per confirmed policy: every refunded grant's expiresAt is set to
 * GREATEST(expires_at, now()) + 7 days, whether the grant was still active or had already
 * expired — so a refund from a system failure never leaves the user worse off in either case.
 *
 * `remaining` is credited back capped at the grant's original `amount` (LEAST(...)), to
 * respect the token_grants_remaining_range CHECK constraint.
 *
 * Idempotent via draws.refundedAmount — calling this twice for the same generation (e.g. a
 * retried cleanup pass) cannot double-credit, since only the un-refunded portion of each
 * draw is ever credited.
 */
export async function refundGeneration(
  generationId: string,
  // `tx` comes from db.transaction(...). Pass it when the refund must commit or roll back
  // together with other writes (failStalePendingRuns does this). Without it, the refund runs
  // in its own transaction, exactly as before. The db export is loosely typed, so tx is too.
  tx?: any,
): Promise<void> {
  if (tx !== undefined) {
    await refundWithin(tx, generationId);
    return;
  }
  await db.transaction(async (own: any) => {
    await refundWithin(own, generationId);
  });
}

async function refundWithin(tx: any, generationId: string): Promise<void> {
  const draws: Array<typeof generationTokenDraws.$inferSelect> = await tx
    .select()
    .from(generationTokenDraws)
    .where(eq(generationTokenDraws.generationId, generationId))
    .for("update");

  for (const draw of draws) {
    const refundable = draw.amount - draw.refundedAmount;
    if (refundable <= 0) continue;

    await tx
      .update(tokenGrants)
      .set({
        remaining: sql`case when ${tokenGrants.revokedAt} is null then least(${tokenGrants.remaining} + ${refundable}, ${tokenGrants.amount}) else ${tokenGrants.remaining} end`,
        expiresAt: sql`greatest(${tokenGrants.expiresAt}, now()) + make_interval(days => ${REFUND_EXTENSION_DAYS})`,
      })
      .where(eq(tokenGrants.id, draw.grantId));

    await tx.update(generationTokenDraws).set({ refundedAmount: draw.amount }).where(eq(generationTokenDraws.id, draw.id));
  }
}
