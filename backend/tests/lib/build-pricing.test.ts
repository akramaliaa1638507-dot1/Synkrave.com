import { describe, expect, it } from "vitest";
import { creditsForMicroUsd, percentile, summarizeBuildCosts, usd, type CostRow } from "../../src/codegen/build-pricing";

/**
 * Pricing and cost reading (phase 19, first part), pure. These check the arithmetic and the reading of cost
 * rows. They cannot show what a build REALLY costs: every cost in here is a made-up number. The real figures
 * come from the measurement run, read through GET /api/admin/build-costs. The routes are in
 * tests/db/build-pricing-routes.test.ts, not run by the assistant.
 */

const P = { margin: 2, usdPerCredit: 0.03 };

describe("creditsForMicroUsd", () => {
  it("rounds up, never undercharges, and charges at least one credit for anything that cost something", () => {
    expect(creditsForMicroUsd(0, P)).toBe(0);
    expect(creditsForMicroUsd(1, P)).toBe(1);
    expect(creditsForMicroUsd(15_000, P)).toBe(1);
    expect(creditsForMicroUsd(30_000, P)).toBe(2);
    expect(creditsForMicroUsd(30_001, P)).toBe(3);
    expect(creditsForMicroUsd(1_500_000, P)).toBe(100);
  });

  it("does not round an exact whole number of credits up by one", () => {
    expect(creditsForMicroUsd(450_000, { margin: 2, usdPerCredit: 0.03 })).toBe(30);
    expect(creditsForMicroUsd(100_000, { margin: 3, usdPerCredit: 0.1 })).toBe(3);
  });

  it("follows the margin and the credit price", () => {
    expect(creditsForMicroUsd(1_000_000, { margin: 2, usdPerCredit: 0.01 })).toBe(200);
    expect(creditsForMicroUsd(1_000_000, { margin: 1, usdPerCredit: 0.01 })).toBe(100);
    expect(creditsForMicroUsd(1_000_000, { margin: 2, usdPerCredit: 0.012 })).toBe(167);
  });

  it("refuses a pricing that is not positive, and ignores a cost that is not a number", () => {
    expect(() => creditsForMicroUsd(10, { margin: 0, usdPerCredit: 0.03 })).toThrow();
    expect(() => creditsForMicroUsd(10, { margin: 2, usdPerCredit: 0 })).toThrow();
    expect(creditsForMicroUsd(Number.NaN, P)).toBe(0);
    expect(creditsForMicroUsd(-5, P)).toBe(0);
  });
});

describe("percentile and usd", () => {
  it("uses the nearest rank", () => {
    const list = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    expect(percentile(list, 50)).toBe(5);
    expect(percentile(list, 90)).toBe(9);
    expect(percentile(list, 100)).toBe(10);
    expect(percentile([7], 90)).toBe(7);
    expect(percentile([], 50)).toBe(0);
    expect(usd(1_234_567)).toBe(1.2346);
  });
});

const row = (over: Partial<CostRow> = {}): CostRow => ({
  id: "j", target: "web", status: "completed", model: "m", createdAt: "2026-12-08T00:00:00Z",
  inputTokens: 1000, outputTokens: 500, cacheWriteTokens: 200, cacheReadTokens: 300, costMicroUsd: 300_000, repairs: 0,
  fixes: { count: 0, accepted: 0, failed: 0, costMicroUsd: 0 }, ...over,
});

describe("summarizeBuildCosts", () => {
  it("ignores builds that are not finished and groups by target", () => {
    const out = summarizeBuildCosts([row(), row({ status: "running" }), row({ status: "pending" }), row({ target: "agent", status: "failed" })], P);
    expect(out.jobsConsidered).toBe(2);
    expect(Object.keys(out.byTarget)).toEqual(["agent", "web"]);
    expect(out.byTarget.web).toMatchObject({ jobs: 1, completed: 1, failed: 0 });
    expect(out.byTarget.agent).toMatchObject({ jobs: 1, completed: 0, failed: 1 });
  });

  it("works out average, median, p90, max and the credits the margin would charge", () => {
    const costs = [100_000, 200_000, 300_000, 400_000, 1_000_000];
    const out = summarizeBuildCosts(costs.map((c, i) => row({ id: `j${i}`, costMicroUsd: c, repairs: i % 2 })), P);
    const web = out.byTarget.web;
    expect(web?.avgCostUsd).toBe(0.4);
    expect(web?.p50CostUsd).toBe(0.3);
    expect(web?.p90CostUsd).toBe(1);
    expect(web?.maxCostUsd).toBe(1);
    expect(web?.avgCreditsAtMargin).toBe(((7 + 14 + 20 + 27 + 67) / 5));
    expect(web?.avgRepairs).toBe(0.4);
    expect(web?.avgInputTokens).toBe(1500);
    expect(web?.avgOutputTokens).toBe(500);
    expect(out.totals.buildCostUsd).toBe(2);
  });

  it("adds up the cost of chat fixes per target and in total", () => {
    const out = summarizeBuildCosts(
      [row({ fixes: { count: 2, accepted: 1, failed: 1, costMicroUsd: 100_000 } }), row({ id: "k", fixes: { count: 1, accepted: 1, failed: 0, costMicroUsd: 50_000 } })],
      P,
    );
    expect(out.byTarget.web?.fixes).toEqual({ count: 3, avgCostUsd: 0.05 });
    expect(out.totals.fixCostUsd).toBe(0.15);
    expect(out.jobs[0]?.fixes).toEqual({ count: 2, accepted: 1, failed: 1, costUsd: 0.1 });
  });

  it("answers an empty list with zeros, not errors", () => {
    expect(summarizeBuildCosts([], P)).toEqual({ jobsConsidered: 0, byTarget: {}, totals: { buildCostUsd: 0, fixCostUsd: 0 }, jobs: [] });
  });

  it("lists each build with its credits and tokens", () => {
    const out = summarizeBuildCosts([row({ costMicroUsd: 30_001 })], P);
    expect(out.jobs[0]).toMatchObject({ costUsd: 0.03, creditsAtMargin: 3, tokens: { input: 1000, output: 500, cacheWrite: 200, cacheRead: 300 } });
  });
});
