import { describe, expect, it } from "vitest";
import { ceilingCredits, planDrawReturn, planSettlement, type Draw } from "../../src/codegen/charge-math";

/**
 * The arithmetic of charging for builds and fixes (phase 19, part 2), pure: when to settle, how much to keep,
 * and how returned credits are split over the grants they came from. No database. What these tests cannot
 * show: the transaction and locking around it (tests/db/build-charges.test.ts, not run by the assistant).
 */

const P = { margin: 2, usdPerCredit: 0.03 };

describe("planSettlement", () => {
  it("waits while the build is still going", () => {
    for (const outcome of ["pending", "running"] as const) expect(planSettlement({ reserved: 100, outcome, costMicroUsd: 0, pricing: P })).toEqual({ action: "wait" });
  });

  it("refunds everything when the build failed, whatever it cost", () => {
    expect(planSettlement({ reserved: 100, outcome: "failed", costMicroUsd: 900_000, pricing: P })).toEqual({ action: "refund_all", charged: 0, returned: 100 });
  });

  it("keeps the real cost in credits and returns the rest when the build completed", () => {
    expect(planSettlement({ reserved: 100, outcome: "completed", costMicroUsd: 300_000, pricing: P })).toEqual({ action: "settle", charged: 20, returned: 80 });
    expect(planSettlement({ reserved: 100, outcome: "completed", costMicroUsd: 1, pricing: P })).toEqual({ action: "settle", charged: 1, returned: 99 });
  });

  it("never keeps more than was reserved", () => {
    expect(planSettlement({ reserved: 10, outcome: "completed", costMicroUsd: 99_000_000, pricing: P })).toEqual({ action: "settle", charged: 10, returned: 0 });
  });

  it("charges nothing for a completed run that cost nothing", () => {
    expect(planSettlement({ reserved: 10, outcome: "completed", costMicroUsd: 0, pricing: P })).toEqual({ action: "settle", charged: 0, returned: 10 });
  });

  it("refuses a reservation that is not a positive whole number", () => {
    for (const reserved of [0, -1, 1.5]) expect(() => planSettlement({ reserved, outcome: "completed", costMicroUsd: 1, pricing: P })).toThrow();
  });
});

const draw = (id: string, grantId: string, amount: number, createdAt: string, refundedAmount = 0): Draw => ({ id, grantId, amount, refundedAmount, createdAt });

describe("planDrawReturn", () => {
  const draws = [draw("d1", "gOld", 30, "2026-12-08T10:00:00Z"), draw("d2", "gNew", 50, "2026-12-08T10:00:01Z")];

  it("returns to the newest draw first and to the exact grant it came from", () => {
    expect(planDrawReturn(draws, 20)).toEqual([{ drawId: "d2", grantId: "gNew", credits: 20 }]);
    expect(planDrawReturn(draws, 60)).toEqual([{ drawId: "d2", grantId: "gNew", credits: 50 }, { drawId: "d1", grantId: "gOld", credits: 10 }]);
    expect(planDrawReturn(draws, 80)).toEqual([{ drawId: "d2", grantId: "gNew", credits: 50 }, { drawId: "d1", grantId: "gOld", credits: 30 }]);
  });

  it("returns nothing for 0 and refuses more than is outstanding", () => {
    expect(planDrawReturn(draws, 0)).toEqual([]);
    expect(() => planDrawReturn(draws, 81)).toThrow();
    expect(() => planDrawReturn(draws, -1)).toThrow();
    expect(() => planDrawReturn(draws, 1.5)).toThrow();
  });

  it("skips what was already returned, so a second return cannot double credit", () => {
    const partly = [draw("d1", "gOld", 30, "2026-12-08T10:00:00Z", 30), draw("d2", "gNew", 50, "2026-12-08T10:00:01Z", 45)];
    expect(planDrawReturn(partly, 5)).toEqual([{ drawId: "d2", grantId: "gNew", credits: 5 }]);
    expect(() => planDrawReturn(partly, 6)).toThrow();
  });

  it("is steady when two draws have the same time", () => {
    const same = [draw("a", "g1", 5, "2026-12-08T10:00:00Z"), draw("b", "g2", 5, "2026-12-08T10:00:00Z")];
    expect(planDrawReturn(same, 5)).toEqual(planDrawReturn([...same].reverse(), 5));
  });
});

describe("ceilingCredits", () => {
  it("is at least one credit and follows the plan's credit price", () => {
    expect(ceilingCredits(1_500_000, P)).toBe(100);
    expect(ceilingCredits(1, P)).toBe(1);
    expect(ceilingCredits(1_500_000, { margin: 2, usdPerCredit: 0.06 })).toBe(50);
  });
});
