import { describe, expect, it } from "vitest";
import { costUsd, findRates, SPIKE_RATES } from "../../spike/rates";
import { getRatesByApiModelId } from "../../src/config/models";

/**
 * Phase 8 spike helpers. These do not touch the app. They guard the spike's cost table so a typo
 * there cannot quietly make the measured cost wrong.
 */
describe("spike rates", () => {
  it("reproduces the worked example of the official pricing page (Opus 5.5)", () => {
    const opus = findRates("claude-opus-5-5");
    expect(opus).toBeDefined();
    // 10,000 fresh input + 40,000 cache reads + 15,000 output = $0.348 without the session fee.
    const usd = costUsd(opus!, { inputTokens: 10_000, cacheReadTokens: 40_000, cacheWriteTokens: 0, outputTokens: 15_000 });
    expect(usd).toBeCloseTo(0.348, 6);
  });

  it("has positive numbers, and a cache write that costs 1.25x the input price", () => {
    for (const r of SPIKE_RATES) {
      expect(r.inputUsdPerMTok).toBeGreaterThan(0);
      expect(r.outputUsdPerMTok).toBeGreaterThan(r.inputUsdPerMTok);
      expect(r.cacheHitUsdPerMTok).toBeLessThan(r.inputUsdPerMTok);
      expect(r.cacheWriteUsdPerMTok).toBeCloseTo(r.inputUsdPerMTok * 1.25, 6);
    }
  });

  it("has no duplicate model ids", () => {
    const ids = SPIKE_RATES.map((r) => r.apiModelId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("agrees with backend/src/config/models.ts for every model that file already knows", () => {
    for (const r of SPIKE_RATES) {
      const configured = getRatesByApiModelId(r.apiModelId);
      if (configured !== undefined) {
        expect(configured.inputUsdPerMTok).toBe(r.inputUsdPerMTok);
        expect(configured.outputUsdPerMTok).toBe(r.outputUsdPerMTok);
      }
    }
  });
});
