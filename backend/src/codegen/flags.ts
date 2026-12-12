/**
 * Mode A switch (phase 9). Mode A is the "build working code" product. It is OFF unless both
 * of these are set in the backend environment:
 *
 *   MODE_A_ENABLED    1, true, yes or on
 *   MODE_A_ALLOWLIST  comma separated user ids or email addresses that may use Mode A
 *
 * Until phase 17 (credits and pricing) Mode A costs real money per run and nobody is charged,
 * so only allowlisted accounts may call it. An empty allowlist means nobody.
 *
 * Values are read from process.env on every call (not cached like config/env.ts), so a change
 * in the Vercel settings applies after a redeploy and tests can switch the flag per test.
 *
 * Rollout (phase 21, part 2): the entry "*" in MODE_A_ALLOWLIST means everyone who is signed in. It only
 * counts while MODE_A_CHARGING is on, so Mode A can never be opened to everyone for free by mistake. With
 * charging off, "*" is ignored and only the named entries count. See docs/LAUNCH-CHECKLIST.md.
 */
import { isChargingEnabled } from "./charging-flag";

export const EVERYONE = "*";

const TRUE_VALUES = new Set(["1", "true", "yes", "on"]);

export interface ModeAUser {
  readonly id: string;
  readonly email: string;
}

export function isModeAEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return TRUE_VALUES.has((env.MODE_A_ENABLED ?? "").trim().toLowerCase());
}

export interface Allowlist {
  readonly ids: ReadonlySet<string>;
  readonly emails: ReadonlySet<string>;
}

/** An entry with an @ is an email address, anything else is a user id. All compared in lower case. */
export function parseAllowlist(raw: string | undefined): Allowlist {
  const ids = new Set<string>();
  const emails = new Set<string>();
  for (const part of (raw ?? "").split(",")) {
    const entry = part.trim().toLowerCase();
    if (entry === "") continue;
    if (entry.includes("@")) {
      emails.add(entry);
    } else {
      ids.add(entry);
    }
  }
  return { ids, emails };
}

/** True only when Mode A is switched on AND this person is on the allowlist. */
export function isModeAAllowedFor(user: ModeAUser, env: NodeJS.ProcessEnv = process.env): boolean {
  if (!isModeAEnabled(env)) return false;
  const allowlist = parseAllowlist(env.MODE_A_ALLOWLIST);
  if (allowlist.ids.has(EVERYONE) && isChargingEnabled(env)) return true;
  return allowlist.ids.has(user.id.toLowerCase()) || allowlist.emails.has(user.email.toLowerCase());
}
