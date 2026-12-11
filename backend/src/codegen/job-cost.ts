import type { ModelRates } from "../config/models";

/**
 * What a build job has cost so far, and whether the next model call may start (phase 10).
 *
 * Units: micro dollars (millionths of a dollar). With a price in dollars per million tokens, one
 * token costs exactly that many micro dollars, so the arithmetic below needs no scaling.
 *
 * The figure is a deliberate UPPER BOUND:
 *   - cache writes are charged at 1.25 x the input price (the documented 5 minute write price)
 *   - cache reads are charged at the FULL input price, although the provider charges much less
 * Rates come only from config/models.ts. This module never holds a price.
 */

export interface UsageTotals {
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
}

export const ZERO_USAGE: UsageTotals = { inputTokens: 0, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0 };

export function addUsage(a: UsageTotals, b: UsageTotals): UsageTotals {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens,
    cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
  };
}

export function costMicroUsd(rates: ModelRates, usage: UsageTotals): number {
  const input = usage.inputTokens + usage.cacheWriteTokens * 1.25 + usage.cacheReadTokens;
  return Math.ceil(input * rates.inputUsdPerMTok + usage.outputTokens * rates.outputUsdPerMTok);
}

/** Rough size of a prompt: 3 characters per token. A guess, only used to decide whether a call could cross the cap. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3);
}

/** The most one call could cost: its (estimated) input plus the full output allowance. */
export function worstCaseCallMicroUsd(rates: ModelRates, promptChars: number, maxOutputTokens: number): number {
  return costMicroUsd(rates, { ...ZERO_USAGE, inputTokens: estimateTokens("x".repeat(promptChars)), outputTokens: maxOutputTokens });
}

/** True when starting a call with this worst case could take the job past its cap. */
export function wouldPassCap(spentMicroUsd: number, worstCaseMicroUsd: number, capMicroUsd: number): boolean {
  return spentMicroUsd + worstCaseMicroUsd > capMicroUsd;
}
