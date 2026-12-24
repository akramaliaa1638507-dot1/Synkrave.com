import { describe, expect, it } from "vitest";
import { isModeAAllowedFor, isModeAEnabled } from "../../src/codegen/flags";

const USER = { id: "11111111-2222-3333-4444-555555555555", email: "owner@example.test" };

describe("Mode A flag", () => {
  it("is off when nothing is set", () => {
    expect(isModeAEnabled({})).toBe(false);
    expect(isModeAAllowedFor(USER, {})).toBe(false);
  });

  it("switches on only for the documented values", () => {
    for (const on of ["1", "true", "TRUE", " yes ", "on"]) {
      expect(isModeAEnabled({ MODE_A_ENABLED: on })).toBe(true);
    }
    for (const off of ["", "0", "false", "no", "enabled", "2"]) {
      expect(isModeAEnabled({ MODE_A_ENABLED: off })).toBe(false);
    }
  });

  it("allows every signed-in person while the flag is on", () => {
    expect(isModeAAllowedFor(USER, { MODE_A_ENABLED: "1" })).toBe(true);
  });

  it("never allows anyone while the flag is off, even a listed user", () => {
    expect(isModeAAllowedFor(USER, { MODE_A_ALLOWLIST: USER.email })).toBe(false);
    expect(isModeAAllowedFor(USER, { MODE_A_ENABLED: "0", MODE_A_ALLOWLIST: USER.id })).toBe(false);
  });
});
