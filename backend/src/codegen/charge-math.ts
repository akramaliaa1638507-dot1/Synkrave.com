import { creditsForMicroUsd, type CreditPricing } from "./build-pricing";

/**
 * The arithmetic of charging for a build or a chat fix (phase 19, part 2). Pure: no database, no clock.
 *
 * The flow is reserve, then settle:
 *   1. When a build or fix starts, the CEILING in credits is reserved (taken from the person's grants).
 *   2. When it ends, the real cost is worked out and only that is kept. The rest goes back.
 *   3. A build that failed, and a fix that produced nothing usable, are refunded in full. The person never
 *      pays for nothing. The provider cost of those stays on Synkrave's books (visible in the admin cost view).
 *
 * Returning unused reserve does NOT extend a grant's expiry. A full refund after a failure DOES (the same
 * 7 day rule as today's generation refunds, lib/tokenWallet.ts), so a failure never leaves the person worse off.
 */

export type ChargeKind = "build" | "fix";

export type JobOutcome = "pending" | "running" | "completed" | "failed";

export type Settlement =
  | { action: "wait" }
  | { action: "settle"; charged: number; returned: number }
  | { action: "refund_all"; charged: 0; returned: number };

/** What to do with a reservation, given how the thing it paid for ended. */
export function planSettlement(input: { reserved: number; outcome: JobOutcome; costMicroUsd: number; pricing: CreditPricing }): Settlement {
  const { reserved, outcome } = input;
  if (!Number.isInteger(reserved) || reserved <= 0) throw new Error("planSettlement: reserved must be a positive whole number");
  if (outcome === "pending" || outcome === "running") return { action: "wait" };
  if (outcome === "failed") return { action: "refund_all", charged: 0, returned: reserved };
  // Never keep more than was reserved, even if the saved cost went a little over the cap.
  const charged = Math.min(reserved, creditsForMicroUsd(input.costMicroUsd, input.pricing));
  return { action: "settle", charged, returned: reserved - charged };
}

export interface Draw {
  id: string;
  grantId: string;
  amount: number;
  refundedAmount: number;
  /** When the draw was made. Used to return credits to the newest draws first. */
  createdAt: Date | string;
}

export interface DrawReturn {
  drawId: string;
  grantId: string;
  /** Credits returned to this draw's grant now. */
  credits: number;
}

/**
 * Splits `credits` over the draws of a charge, newest draw first, never more than a draw still has outstanding
 * (amount minus what was already returned). Returns the pieces, or throws when the draws cannot hold that many.
 * Returning to the NEWEST draws first leaves the oldest grants used up, which keeps the first-in, first-out
 * order of spending intact. Each credit goes back to the exact grant it came from, never to another one.
 */
export function planDrawReturn(draws: readonly Draw[], credits: number): DrawReturn[] {
  if (!Number.isInteger(credits) || credits < 0) throw new Error("planDrawReturn: credits must be a whole number, 0 or more");
  const outstanding = draws.reduce((sum, d) => sum + (d.amount - d.refundedAmount), 0);
  if (credits > outstanding) throw new Error(`planDrawReturn: cannot return ${credits}, only ${outstanding} outstanding`);

  const newestFirst = [...draws].sort((a, b) => {
    const diff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    return diff !== 0 ? diff : a.id < b.id ? 1 : -1;
  });
  const pieces: DrawReturn[] = [];
  let left = credits;
  for (const draw of newestFirst) {
    if (left <= 0) break;
    const room = draw.amount - draw.refundedAmount;
    if (room <= 0) continue;
    const credits_ = Math.min(room, left);
    pieces.push({ drawId: draw.id, grantId: draw.grantId, credits: credits_ });
    left -= credits_;
  }
  return pieces;
}

/**
 * How a ceiling is worked out for a person: the cap in credits at their own plan's credit price, and
 * the price snapshot that is saved with the charge so settling later uses the same price.
 */
export function ceilingCredits(capMicroUsd: number, pricing: CreditPricing): number {
  return Math.max(1, creditsForMicroUsd(capMicroUsd, pricing));
}
