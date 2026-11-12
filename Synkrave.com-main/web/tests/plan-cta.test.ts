import { describe, expect, it } from "vitest";
import type { Credits, Tier } from "../lib/api/types";
import { upgradeLabel } from "../lib/plan-cta";

function user(tier: Tier, level: Credits["level"] | null): Parameters<typeof upgradeLabel>[0] {
  return { tier, credits: level === null ? null : { remaining: 10, allotment: 100, level } };
}

describe("upgradeLabel", () => {
  it("offers Pro to free and starter, even when credits are used up", () => {
    expect(upgradeLabel(user("free", null))).toBe("Upgrade to Pro");
    expect(upgradeLabel(user("starter", "ok"))).toBe("Upgrade to Pro");
    expect(upgradeLabel(user("starter", "exhausted"))).toBe("Upgrade to Pro");
  });

  it("offers more credits when they are low or used up on a higher plan", () => {
    expect(upgradeLabel(user("pro", "low"))).toBe("Get more credits");
    expect(upgradeLabel(user("elite", "exhausted"))).toBe("Get more credits");
    expect(upgradeLabel(user("enterprise", "exhausted"))).toBe("Get more credits");
  });

  it("offers a plan upgrade to pro and elite when credits are fine", () => {
    expect(upgradeLabel(user("pro", "ok"))).toBe("Upgrade plan");
    expect(upgradeLabel(user("elite", null))).toBe("Upgrade plan");
  });

  it("offers nothing to enterprise when credits are fine", () => {
    expect(upgradeLabel(user("enterprise", "ok"))).toBeNull();
  });
});
