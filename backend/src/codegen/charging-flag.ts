/**
 * The charging switch of Mode A (phase 19, part 2). OFF unless MODE_A_CHARGING is 1, true, yes or on in the
 * backend environment. While it is off, builds and chat fixes cost the person nothing (as before) and no
 * credit is reserved. Settling and reconciling still work on charges that already exist, so switching it off
 * later can never leave credits stuck.
 *
 * Read from process.env on every call, like the other Mode A switches, so tests can flip it per test.
 * Mode A itself still needs MODE_A_ENABLED and the allowlist (codegen/flags.ts): this switch does not
 * widen who may use Mode A.
 */
const TRUE_VALUES = new Set(["1", "true", "yes", "on"]);

export function isChargingEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return TRUE_VALUES.has((env.MODE_A_CHARGING ?? "").trim().toLowerCase());
}
