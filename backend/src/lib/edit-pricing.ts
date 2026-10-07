import { PLANS } from "../config/plans";
import { HttpError } from "./http";

/**
 * Dynamic, token-based pricing for chat blueprint edits (Phase 3 Step 1).
 *
 * Replaces the flat RUN_COST = 1 used by /api/generate. For an edit we:
 *   1. take the summed input + output tokens the model actually used,
 *   2. price them at the model's official API rates (USD per million tokens),
 *   3. multiply by our profit margin,
 *   4. convert the resulting dollars into customer credits (the same unit the token wallet
 *      in lib/tokenWallet.ts stores and deducts).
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

interface ModelRate {
  readonly inputUsdPerMTok: number;
  readonly outputUsdPerMTok: number;
}

/**
 * Official API rates in USD per 1,000,000 tokens, keyed by the exact apiModelId from
 * config/models.ts.
 *
 * `null` means "rates not entered yet". In that case FALLBACK_RATE (below) is used, so an edit
 * never fails with a config error. To price a model exactly, replace `null` with
 * { inputUsdPerMTok: <number>, outputUsdPerMTok: <number> } copied from Anthropic's official
 * pricing page.
 */
const MODEL_RATES: Readonly<Record<string, ModelRate | null>> = Object.freeze({
  "claude-fable-5-1": null,
});

/**
 * Used ONLY when a model has no entry (or a null entry) in MODEL_RATES. These numbers are a
 * deliberately high PLACEHOLDER, not Anthropic's official prices. Replace them with the
 * official rates of your main model, or fill in MODEL_RATES, as soon as you can. A warning is
 * logged once per model while this is in use.
 */
const FALLBACK_RATE: ModelRate = Object.freeze({ inputUsdPerMTok: 15, outputUsdPerMTok: 75 });

const warnedFallbackModels = new Set<string>();

/**
 * Profit layer on top of the provider cost. 2 means we charge exactly 2x what the provider
 * bills us. Change this one number to change the margin for every edit.
 * Wallet credits are whole numbers, so the credits are rounded up after this multiplication.
 */
export const PROFIT_MARGIN_MULTIPLIER = 2;

const TOKENS_PER_MTOK = 1_000_000;
/** Absorbs floating-point noise so an exact whole number of credits is not rounded up by one. */
const CEIL_EPSILON = 1e-9;

let cachedUsdPerCredit: number | undefined;

/**
 * USD value of one credit, derived from PLANS so it can never drift from real prices.
 *
 * Credits are sold at different effective prices per tier (e.g. Starter ~$0.030, Enterprise
 * ~$0.012). We convert dollars to credits at the LOWEST price per credit among paid tiers,
 * so even the cheapest-credit customers cover cost + margin. Customers on pricier tiers
 * simply get a little more margin for us, never a loss.
 */
export function getUsdPerCredit(): number {
  if (cachedUsdPerCredit !== undefined) {
    return cachedUsdPerCredit;
  }
  let lowest = Number.POSITIVE_INFINITY;
  for (const plan of Object.values(PLANS)) {
    if (plan.limit.kind !== "monthly" || plan.limit.runs <= 0 || plan.priceUsdMonthly <= 0) {
      continue; // free tier has no price per credit
    }
    lowest = Math.min(lowest, plan.priceUsdMonthly / plan.limit.runs);
  }
  if (!Number.isFinite(lowest) || lowest <= 0) {
    throw new HttpError(
      500,
      "edit_pricing_not_configured",
      "Edit pricing is unavailable right now. Try again later.",
    );
  }
  cachedUsdPerCredit = lowest;
  return lowest;
}

function getModelRate(apiModelId: string): ModelRate {
  const rate = MODEL_RATES[apiModelId];
  if (rate === undefined || rate === null) {
    if (!warnedFallbackModels.has(apiModelId)) {
      warnedFallbackModels.add(apiModelId);
      console.warn(`[edit-pricing] no API rates configured for model "${apiModelId}", using the fallback rate`);
    }
    return FALLBACK_RATE;
  }
  if (
    !Number.isFinite(rate.inputUsdPerMTok) ||
    !Number.isFinite(rate.outputUsdPerMTok) ||
    rate.inputUsdPerMTok < 0 ||
    rate.outputUsdPerMTok < 0
  ) {
    console.error(`[edit-pricing] invalid API rates for model "${apiModelId}"`);
    throw new HttpError(
      500,
      "edit_pricing_not_configured",
      "Edit pricing is unavailable right now. Try again later.",
    );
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

/** Adds up usage across every model call that belonged to one edit (e.g. a retry). */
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
 * The full price breakdown for one edit. `credits` is the integer to pass to
 * consumeTokens(); the dollar fields are for logging and for storing next to the run.
 */
export function computeEditCharge(apiModelId: string, usage: EditTokenUsage): EditCharge {
  assertTokenCount(usage.inputTokens, "inputTokens");
  assertTokenCount(usage.outputTokens, "outputTokens");

  const rate = getModelRate(apiModelId);
  const usdPerCredit = getUsdPerCredit();

  const providerCost =
    (usage.inputTokens * rate.inputUsdPerMTok + usage.outputTokens * rate.outputUsdPerMTok) / TOKENS_PER_MTOK;
  const charged = providerCost * PROFIT_MARGIN_MULTIPLIER;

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
 * Worst-case credits for an edit, for a balance check BEFORE calling the model (the real
 * usage isn't known until the model has answered). Pass the estimated input size of the
 * request and the max_tokens cap the request will use; the real charge can never exceed it.
 */
export function estimateMaxEditCredits(
  apiModelId: string,
  estimatedInputTokens: number,
  maxOutputTokens: number,
): number {
  return computeEditCharge(apiModelId, {
    inputTokens: Math.max(0, Math.ceil(estimatedInputTokens)),
    outputTokens: Math.max(0, Math.ceil(maxOutputTokens)),
  }).credits;
    }
