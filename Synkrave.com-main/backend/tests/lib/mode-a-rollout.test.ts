import { describe, expect, it, vi } from "vitest";
import { isModeAAllowedFor } from "../../src/codegen/flags";
import { cleanTags, levelForBuildFailure, MODE_A_ALERTS, reportModeA } from "../../src/lib/mode-a-alerts";

/** Phase 21, part 2: opening Mode A to everyone ("*") and the alert helper. Pure, no database, no Sentry. */

const USER = { id: "11111111-2222-3333-4444-555555555555", email: "someone@example.test" };

describe("rollout to everyone", () => {
  it("lets everyone in with * only while charging is on", () => {
    expect(isModeAAllowedFor(USER, { MODE_A_ENABLED: "1", MODE_A_ALLOWLIST: "*", MODE_A_CHARGING: "1" })).toBe(true);
    expect(isModeAAllowedFor(USER, { MODE_A_ENABLED: "1", MODE_A_ALLOWLIST: "owner@x.test, *", MODE_A_CHARGING: "on" })).toBe(true);
  });

  it("ignores * while charging is off, so Mode A is never free for everyone by mistake", () => {
    expect(isModeAAllowedFor(USER, { MODE_A_ENABLED: "1", MODE_A_ALLOWLIST: "*" })).toBe(false);
    expect(isModeAAllowedFor(USER, { MODE_A_ENABLED: "1", MODE_A_ALLOWLIST: "*", MODE_A_CHARGING: "0" })).toBe(false);
  });

  it("still lets named people in while charging is off", () => {
    expect(isModeAAllowedFor(USER, { MODE_A_ENABLED: "1", MODE_A_ALLOWLIST: `*, ${USER.email}` })).toBe(true);
  });

  it("never lets anyone in while Mode A is off, even with * and charging", () => {
    expect(isModeAAllowedFor(USER, { MODE_A_ALLOWLIST: "*", MODE_A_CHARGING: "1" })).toBe(false);
  });
});

describe("alerts", () => {
  it("keeps only short, safe tags", () => {
    expect(cleanTags({ job_id: "abc", code: "x".repeat(300), "Bad Key": "no", email: 5 })).toEqual({ job_id: "abc", code: "x".repeat(100), email: "5" });
  });

  it("calls failed checks a warning and anything else an error", () => {
    expect(levelForBuildFailure("validation_failed")).toBe("warning");
    expect(levelForBuildFailure("model_error")).toBe("error");
  });

  it("writes one log line and never throws without Sentry", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await reportModeA("daily_total_cap", { spent_micro_usd: 50_000_000 }, "error");
    expect(spy).toHaveBeenCalledTimes(1);
    expect(String(spy.mock.calls[0]?.[0])).toContain("[mode-a-alert] daily_total_cap");
    spy.mockRestore();
    expect(MODE_A_ALERTS).toContain("build_failed");
  });
});
