import { describe, expect, it } from "vitest";
import { TIER_ORDER, getPlan, tierRank } from "../../src/config/plans";
import { isEntitled } from "../../src/lib/billing-sync";
import { LOW_CREDITS_FRACTION, computeCreditLevel } from "../../src/lib/creditLevel";
import {
  extractBearerToken,
  generateSessionToken,
  hashSessionToken,
  isWellFormedToken,
} from "../../src/lib/sessions";

/** Pure logic around sessions, subscriptions and the credit warning. No database is used. */

describe("session tokens", () => {
  it("generates 43-character URL-safe tokens that pass the format check and never repeat", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 100; i += 1) {
      const token = generateSessionToken();
      expect(token).toHaveLength(43);
      expect(isWellFormedToken(token)).toBe(true);
      seen.add(token);
    }
    expect(seen.size).toBe(100);
  });

  it("hashes to 64 hex characters, deterministically, and never equals the token", () => {
    const token = generateSessionToken();
    const hash = hashSessionToken(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashSessionToken(token)).toBe(hash);
    expect(hash).not.toBe(token);
    expect(hashSessionToken(generateSessionToken())).not.toBe(hash);
  });

  it("rejects tokens with the wrong length or characters", () => {
    const good = "a".repeat(43);
    expect(isWellFormedToken(good)).toBe(true);
    expect(isWellFormedToken("a".repeat(42))).toBe(false);
    expect(isWellFormedToken("a".repeat(44))).toBe(false);
    expect(isWellFormedToken("")).toBe(false);
    for (const bad of ["+", "/", "=", " ", "'", ";"]) {
      expect(isWellFormedToken("a".repeat(42) + bad)).toBe(false);
    }
  });
});

describe("extractBearerToken", () => {
  it("returns the token from a Bearer header, ignoring the scheme's case", () => {
    expect(extractBearerToken("Bearer abc123")).toBe("abc123");
    expect(extractBearerToken("bearer abc123")).toBe("abc123");
  });

  it("returns nothing for other schemes, missing tokens, extra parts or oversized headers", () => {
    expect(extractBearerToken(undefined)).toBeUndefined();
    expect(extractBearerToken("Basic abc123")).toBeUndefined();
    expect(extractBearerToken("Bearer")).toBeUndefined();
    expect(extractBearerToken("Bearer a b")).toBeUndefined();
    expect(extractBearerToken("Bearer " + "x".repeat(300))).toBeUndefined();
  });
});

describe("isEntitled (does a subscription still grant its tier?)", () => {
  const future = new Date(Date.now() + 86_400_000);
  const past = new Date(Date.now() - 86_400_000);

  it("grants for trial, active and past_due (payment retry window)", () => {
    expect(isEntitled("on_trial", null)).toBe(true);
    expect(isEntitled("active", null)).toBe(true);
    expect(isEntitled("past_due", null)).toBe(true);
  });

  it("keeps a cancelled subscription until its end date, then stops", () => {
    expect(isEntitled("cancelled", future)).toBe(true);
    expect(isEntitled("cancelled", null)).toBe(true);
    expect(isEntitled("cancelled", past)).toBe(false);
  });

  it("does not grant for expired, unpaid or paused", () => {
    expect(isEntitled("expired", future)).toBe(false);
    expect(isEntitled("unpaid", future)).toBe(false);
    expect(isEntitled("paused", future)).toBe(false);
  });
});

describe("credit level (drives the Upgrade button and the low-credits warning)", () => {
  it("is exhausted at zero or below", () => {
    expect(computeCreditLevel(0, 1200)).toBe("exhausted");
    expect(computeCreditLevel(-5, 1200)).toBe("exhausted");
  });

  it("is low when 10% of the monthly allowance or less is left", () => {
    expect(LOW_CREDITS_FRACTION).toBe(0.1);
    expect(computeCreditLevel(1, 1200)).toBe("low");
    expect(computeCreditLevel(120, 1200)).toBe("low");
    expect(computeCreditLevel(121, 1200)).toBe("ok");
  });

  it("is ok when plenty is left, including more than one month's allowance", () => {
    expect(computeCreditLevel(600, 1200)).toBe("ok");
    expect(computeCreditLevel(5000, 1200)).toBe("ok");
  });

  it("does not misbehave on a zero allowance", () => {
    expect(computeCreditLevel(5, 0)).toBe("ok");
    expect(computeCreditLevel(0, 0)).toBe("exhausted");
  });
});

describe("plans", () => {
  it("orders tiers from lowest to highest", () => {
    expect(TIER_ORDER).toEqual(["free", "starter", "pro", "elite", "enterprise"]);
    expect(tierRank("free")).toBeLessThan(tierRank("starter"));
    expect(tierRank("starter")).toBeLessThan(tierRank("pro"));
    expect(tierRank("pro")).toBeLessThan(tierRank("elite"));
    expect(tierRank("elite")).toBeLessThan(tierRank("enterprise"));
  });

  it("gives free a single lifetime run and every paid tier a positive monthly allowance", () => {
    expect(getPlan("free").limit).toEqual({ kind: "lifetime", runs: 1 });
    for (const tier of TIER_ORDER.filter((t) => t !== "free")) {
      const limit = getPlan(tier).limit;
      expect(limit.kind).toBe("monthly");
      expect(limit.runs).toBeGreaterThan(0);
    }
  });

  it("gives higher tiers larger allowances", () => {
    const paid = TIER_ORDER.filter((t) => t !== "free").map((t) => getPlan(t).limit.runs);
    expect([...paid].sort((a, b) => a - b)).toEqual(paid);
  });
});
