import { getRatesByApiModelId, type ModelRates } from "../config/models";
import { PLANS } from "../config/plans";
import type { MembershipTier } from "../db/schema";
import { HttpError } from "./http";

/**
 * Dynamic, token-based pricing for every paid AI run (chat edits and Bug Fixer runs today).
 *
 * Replaces the flat RUN_COST = 1 used by /api/generate. For a run we:
 *   1. take the summed input + output tokens the model actually used,
 *   2. price them at the model's API rates (USD per million tokens, from config/models.ts),
 *   3. multiply by our profit margin (PROFIT_MARGIN_MULTIPLIER, currently 2),
 *   4. convert the resulting dollars into customer credits (the same unit the token wallet
 *      in lib/tokenWallet.ts stores and deducts).
 *
 * Nothing here knows which AI provider produced the tokens. Any engine only has to report
 * { inputTokens, outputTokens }, and any model only has to carry `rates` in config/models.ts.
 * A model without rates cannot run at all (getRunnableModel), so there is no guessed price.
 *
 * Step 4 can use the credit price of the user's own tier (pass `tier`), which gives a strict
 * 2x of the provider cost in the dollars that user actually paid per credit. Without `tier`
 * it uses the LOWEST credit price among paid tiers (the older, safer-for-us behaviour), which
 * charges every other tier more than 2x.
 *
 * Credits in the wallet are whole numbers, so the credits are rounded UP, with a floor of one
 * credit for any run that used tokens. That rounding means the real ratio is "2x or slightly
 * more", never less.
 *
 * This module is pure: no database, no network. It only computes numbers, so the route
 * decides when to charge (never for a no-op patch) and when to refund (failed validation).
 */

export interface EditTokenUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
}

export interface EditCharge {
  readonly inputTokens: number;
  readonly outputTokens: number;
  /** What the AI provider bills us for this usage, in USD. */
  readonly providerCostUsd: number;
  /** providerCostUsd x PROFIT_MARGIN_MULTIPLIER, in USD. */
  readonly chargedUsd: number;
  /** USD value of one customer credit used for the conversion. */
  readonly usdPerCredit: number;
  /** Whole credits to deduct from the wallet. 0 only when no tokens were used. */
  readonly credits: number;
}

/**
 * Profit layer on top of the provider cost. 2 means we charge exactly 2x what the provider
 * bills us. Change this one number to change the margin for every model and every run.
 * Wallet credits are whole numbers, so the credits are rounded up after this multiplication.
 */
export const PROFIT_MARGIN_MULTIPLIER = 2;

/** Elite pays a lower margin, so each of its credits buys 25% more AI use than at 2x. */
export const ELITE_MARGIN_MULTIPLIER = 1.6;

const TOKENS_PER_MTOK = 1_000_000;
/** Absorbs floating-point noise so an exact whole number of credits is not rounded up by one. */
const CEIL_EPSILON = 1e-9;

let cachedLowestUsdPerCredit: number | undefined;
const cachedUsdPerCreditByTier = new Map<MembershipTier, number>();

function pricingNotConfigured(): HttpError {
  return new HttpError(500, "edit_pricing_not_configured", "Edit pricing is unavailable right now. Try again later.");
}

/**
 * USD value of one credit at the LOWEST price per credit among paid tiers, derived from PLANS
 * so it can never drift from real prices.
 *
 * Credits are sold at different effective prices per tier (e.g. Starter ~$0.030, Enterprise
 * ~$0.012). Converting at the lowest price means even the cheapest-credit customers cover cost
 * plus margin. Customers on pricier tiers pay more than 2x. Used when no tier is given.
 */
export function getUsdPerCredit(): number {
  if (cachedLowestUsdPerCredit !== undefined) {
    return cachedLowestUsdPerCredit;
  }
  let lowest = Number.POSITIVE_INFINITY;
  for (const plan of Object.values(PLANS)) {
    if (plan.limit.kind !== "monthly" || plan.limit.runs <= 0 || plan.priceUsdMonthly <= 0) {
      continue; // free tier has no price per credit
    }
    lowest = Math.min(lowest, plan.priceUsdMonthly / plan.limit.runs);
  }
  if (!Number.isFinite(lowest) || lowest <= 0) {
    throw pricingNotConfigured();
  }
  cachedLowestUsdPerCredit = lowest;
  return lowest;
}

/**
 * USD value of one credit on the given tier (monthly price divided by monthly credits).
 * A tier with no price per credit (free) falls back to getUsdPerCredit(), so this never
 * returns a number that could undercharge.
 */
export function getUsdPerCreditForTier(tier: MembershipTier): number {
  const cached = cachedUsdPerCreditByTier.get(tier);
  if (cached !== undefined) {
    return cached;
  }
  const plan = PLANS[tier];
  const usable = plan !== undefined && plan.limit.kind === "monthly" && plan.limit.runs > 0 && plan.priceUsdMonthly > 0;
  const value = usable ? plan.priceUsdMonthly / plan.limit.runs : getUsdPerCredit();
  if (!Number.isFinite(value) || value <= 0) {
    throw pricingNotConfigured();
  }
  cachedUsdPerCreditByTier.set(tier, value);
  return value;
}

/**
 * The API rates of a model, from config/models.ts. A missing or invalid rate is a config error
 * and fails closed: there is no fallback price, because charging 2x of a guess is not 2x.
 */
function getModelRate(apiModelId: string): ModelRates {
  const rate = getRatesByApiModelId(apiModelId);
  if (rate === undefined || rate === null) {
    console.error(`[edit-pricing] no API rates configured for model "${apiModelId}"`);
    throw pricingNotConfigured();
  }
  if (
    !Number.isFinite(rate.inputUsdPerMTok) ||
    !Number.isFinite(rate.outputUsdPerMTok) ||
    rate.inputUsdPerMTok < 0 ||
    rate.outputUsdPerMTok < 0
  ) {
    console.error(`[edit-pricing] invalid API rates for model "${apiModelId}"`);
    throw pricingNotConfigured();
  }
  return rate;
}

function assertTokenCount(value: number, label: string): void {
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0) {
    console.error(`[edit-pricing] invalid ${label}: ${String(value)}`);
    throw new HttpError(500, "edit_pricing_invalid_usage", "Couldn't work out the cost of this edit.");
  }
}

function roundUsd(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

/** Adds up usage across every model call that belonged to one run (e.g. a retry). */
export function sumUsage(usages: readonly EditTokenUsage[]): EditTokenUsage {
  let inputTokens = 0;
  let outputTokens = 0;
  for (const usage of usages) {
    assertTokenCount(usage.inputTokens, "inputTokens");
    assertTokenCount(usage.outputTokens, "outputTokens");
    inputTokens += usage.inputTokens;
    outputTokens += usage.outputTokens;
  }
  return { inputTokens, outputTokens };
}

/**
 * The full price breakdown for one run. `credits` is the integer to pass to
 * consumeTokens(); the dollar fields are for logging and for storing next to the run.
 *
 * Pass `tier` (the paying user's current tier) for a strict 2x in that user's own credit
 * price. Omit it to keep the older behaviour (lowest paid credit price).
 */
export function computeEditCharge(apiModelId: string, usage: EditTokenUsage, tier?: MembershipTier): EditCharge {
  assertTokenCount(usage.inputTokens, "inputTokens");
  assertTokenCount(usage.outputTokens, "outputTokens");

  const rate = getModelRate(apiModelId);
  const usdPerCredit = tier === undefined ? getUsdPerCredit() : getUsdPerCreditForTier(tier);

  const providerCost = (usage.inputTokens * rate.inputUsdPerMTok + usage.outputTokens * rate.outputUsdPerMTok) / TOKENS_PER_MTOK;
  const charged = providerCost * (tier === "elite" ? ELITE_MARGIN_MULTIPLIER : PROFIT_MARGIN_MULTIPLIER);

  // Wallet credits are whole numbers. Round UP so we never undercharge, with a floor of one
  // credit for any run that actually used tokens.
  const credits = providerCost === 0 ? 0 : Math.max(1, Math.ceil(charged / usdPerCredit - CEIL_EPSILON));

  return {
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    providerCostUsd: roundUsd(providerCost),
    chargedUsd: roundUsd(charged),
    usdPerCredit,
    credits,
  };
}

/**
 * Worst-case credits for a run, for a balance check BEFORE calling the model (the real
 * usage isn't known until the model has answered). Pass the estimated input size of the
 * request and the max_tokens cap the request will use; the real charge can never exceed it.
 * Pass the same `tier` that the final computeEditCharge() call will use.
 */
export function estimateMaxEditCredits(
  apiModelId: string,
  estimatedInputTokens: number,
  maxOutputTokens: number,
  tier?: MembershipTier,
): number {
  return computeEditCharge(
    apiModelId,
    {
      inputTokens: Math.max(0, Math.ceil(estimatedInputTokens)),
      outputTokens: Math.max(0, Math.ceil(maxOutputTokens)),
    },
    tier,
  ).credits;
}
