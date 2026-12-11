import { describe, expect, it } from "vitest";
import { isModeAAllowedFor, isModeAEnabled, parseAllowlist } from "../../src/codegen/flags";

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

  it("allows nobody when the allowlist is empty or missing", () => {
    expect(isModeAAllowedFor(USER, { MODE_A_ENABLED: "1" })).toBe(false);
    expect(isModeAAllowedFor(USER, { MODE_A_ENABLED: "1", MODE_A_ALLOWLIST: " , ," })).toBe(false);
  });

  it("allows a listed user id or email, ignoring case and spaces", () => {
    const env = { MODE_A_ENABLED: "1", MODE_A_ALLOWLIST: " 11111111-2222-3333-4444-555555555555 , Someone@Else.test" };
    expect(isModeAAllowedFor(USER, env)).toBe(true);
    expect(isModeAAllowedFor({ id: "99999999-0000-0000-0000-000000000000", email: "someone@else.test" }, env)).toBe(true);
    expect(isModeAAllowedFor({ id: "99999999-0000-0000-0000-000000000000", email: "nobody@else.test" }, env)).toBe(false);
  });

  it("never allows anyone while the flag is off, even a listed user", () => {
    expect(isModeAAllowedFor(USER, { MODE_A_ALLOWLIST: USER.email })).toBe(false);
    expect(isModeAAllowedFor(USER, { MODE_A_ENABLED: "0", MODE_A_ALLOWLIST: USER.id })).toBe(false);
  });

  it("sorts entries into ids and emails", () => {
    const parsed = parseAllowlist("abc, X@Y.test");
    expect([...parsed.ids]).toEqual(["abc"]);
    expect([...parsed.emails]).toEqual(["x@y.test"]);
  });
});
