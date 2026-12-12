/**
 * SPIKE ONLY. Not used by the app. The app's only source of truth for rates stays
 * backend/src/config/models.ts.
 *
 * These are USD per million tokens, copied on 2026-12-06 from the official page
 * https://platform.claude.com/docs/en/about-claude/pricing (model pricing and prompt caching tables).
 * Re-check that page before trusting a number older than a few weeks.
 */
export interface SpikeRates {
  readonly apiModelId: string;
  readonly label: string;
  readonly inputUsdPerMTok: number;
  readonly outputUsdPerMTok: number;
  /** 5 minute cache write = 1.25 x input (official multiplier). */
  readonly cacheWriteUsdPerMTok: number;
  /** Cache hit price per million tokens (differs per model, see the official table). */
  readonly cacheHitUsdPerMTok: number;
}

export const SPIKE_RATES: readonly SpikeRates[] = [
  { apiModelId: "claude-fable-5-2", label: "Claude Fable 5.2", inputUsdPerMTok: 8, outputUsdPerMTok: 40, cacheWriteUsdPerMTok: 10, cacheHitUsdPerMTok: 0.2 },
  { apiModelId: "claude-opus-5-5", label: "Claude Opus 5.5", inputUsdPerMTok: 4, outputUsdPerMTok: 20, cacheWriteUsdPerMTok: 5, cacheHitUsdPerMTok: 0.2 },
  { apiModelId: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", inputUsdPerMTok: 2, outputUsdPerMTok: 10, cacheWriteUsdPerMTok: 2.5, cacheHitUsdPerMTok: 0.1 },
  // Haiku 5.5 has higher prices for prompts over 100,000 tokens. The spike never sends that much.
  { apiModelId: "claude-haiku-5-5", label: "Claude Haiku 5.5", inputUsdPerMTok: 0.1, outputUsdPerMTok: 0.5, cacheWriteUsdPerMTok: 0.125, cacheHitUsdPerMTok: 0.01 },
  // What backend/src/config/models.ts runs today, for comparison.
  { apiModelId: "claude-fable-5-1", label: "Claude Fable 5.1 (current in models.ts)", inputUsdPerMTok: 10, outputUsdPerMTok: 50, cacheWriteUsdPerMTok: 12.5, cacheHitUsdPerMTok: 0.25 },
];

export function findRates(apiModelId: string): SpikeRates | undefined {
  return SPIKE_RATES.find((r) => r.apiModelId === apiModelId);
}

export interface UsageNumbers {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheWriteTokens: number;
  readonly cacheReadTokens: number;
}

/** Dollar cost of one call from its usage numbers. */
export function costUsd(rates: SpikeRates, usage: UsageNumbers): number {
  const perToken = 1 / 1_000_000;
  return (
    usage.inputTokens * rates.inputUsdPerMTok * perToken +
    usage.cacheWriteTokens * rates.cacheWriteUsdPerMTok * perToken +
    usage.cacheReadTokens * rates.cacheHitUsdPerMTok * perToken +
    usage.outputTokens * rates.outputUsdPerMTok * perToken
  );
}
