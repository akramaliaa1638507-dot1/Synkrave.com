import { describe, expect, it } from "vitest";
import { MODE_A_TABLES, buildModeAStatus } from "../../src/codegen/mode-a-status";

/** The admin Mode A status answer. Pure: plain values in, plain answer out. */

const USER = { id: "11111111-2222-3333-4444-555555555555", email: "owner@example.test" };
const ALL_TABLES = [...MODE_A_TABLES];
const READY_ENV = { MODE_A_ENABLED: "1", MODE_A_ALLOWLIST: "owner@example.test", ANTHROPIC_API_KEY: "sk-test-not-real", VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_SHA: "abcdef1234567890" };

describe("mode a status", () => {
  it("says ready when everything is in place", () => {
    const s = buildModeAStatus({ env: READY_ENV, user: USER, tablesPresent: ALL_TABLES });
    expect(s.ready).toBe(true);
    expect(s.problems).toEqual([]);
    expect(s.you.allowed).toBe(true);
    expect(s.deployment).toEqual({ environment: "preview", commit: "abcdef1" });
    expect(s.flags).toMatchObject({ enabled: true, paused: false, charging: false, allowlistEntries: 1, everyone: false });
  });

  it("names each missing piece", () => {
    const off = buildModeAStatus({ env: { ...READY_ENV, MODE_A_ENABLED: "" }, user: USER, tablesPresent: ALL_TABLES });
    expect(off.ready).toBe(false);
    expect(off.problems.join(" ")).toContain("MODE_A_ENABLED");

    const notListed = buildModeAStatus({ env: { ...READY_ENV, MODE_A_ALLOWLIST: "someone.else@example.test" }, user: USER, tablesPresent: ALL_TABLES });
    expect(notListed.you.allowed).toBe(false);
    expect(notListed.problems.join(" ")).toContain("MODE_A_ALLOWLIST");

    const noTables = buildModeAStatus({ env: READY_ENV, user: USER, tablesPresent: ["build_specs"] });
    expect(noTables.tables).toEqual({ build_specs: true, build_jobs: false, build_edits: false, build_charges: false });
    expect(noTables.problems.join(" ")).toContain("build_jobs, build_edits, build_charges");

    const noKey = buildModeAStatus({ env: { ...READY_ENV, ANTHROPIC_API_KEY: "  " }, user: USER, tablesPresent: ALL_TABLES });
    expect(noKey.anthropicKeySet).toBe(false);
    expect(noKey.problems.join(" ")).toContain("ANTHROPIC_API_KEY");
  });

  it("explains the * entry that does nothing while charging is off", () => {
    const s = buildModeAStatus({ env: { ...READY_ENV, MODE_A_ALLOWLIST: "*" }, user: USER, tablesPresent: ALL_TABLES });
    expect(s.flags.everyone).toBe(true);
    expect(s.you.allowed).toBe(false);
    const withCharging = buildModeAStatus({ env: { ...READY_ENV, MODE_A_ALLOWLIST: "*", MODE_A_CHARGING: "1" }, user: USER, tablesPresent: ALL_TABLES });
    expect(withCharging.you.allowed).toBe(true);
  });

  it("never returns the key, the email list or any secret", () => {
    const text = JSON.stringify(buildModeAStatus({ env: READY_ENV, user: USER, tablesPresent: ALL_TABLES }));
    expect(text.includes("sk-test-not-real")).toBe(false);
    expect(text.includes("owner@example.test")).toBe(false);
  });
});
