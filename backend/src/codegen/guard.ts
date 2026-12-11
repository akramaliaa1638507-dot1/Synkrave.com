import { isModeAEnabled } from "./flags";

/**
 * Mode A protection (phase 21, part 1). Pure: no database, no network. The parts that read the
 * database are in spend-store.ts, the Express pieces in guard-gates.ts.
 *
 * 1. Pause switch. MODE_A_PAUSED (1, true, yes or on) stops all new paid work: new specs, new builds and
 *    new fixes answer 503 mode_a_paused, and a build that is already running is stopped before its next
 *    model call (build-inngest.ts). Reading, downloading and exporting finished builds keep working.
 *    MODE_A_ENABLED off is the harder switch: every Mode A path disappears (404) and running builds stop too.
 *
 * 2. Daily spend caps, counted from what the database says was spent in the last 24 hours (an upper
 *    bound, see job-cost.ts). They hold across all server instances, unlike the in-memory rate limits.
 *      MODE_A_DAILY_USER_CAP_USD   most one person may spend in 24 hours, default 10
 *      MODE_A_DAILY_TOTAL_CAP_USD  most all people together may spend in 24 hours, default 50
 *    BOTH DEFAULTS ARE GUESSES, not measurements (phase 8 is still open). A value above the ceiling is
 *    ignored, so a typo cannot remove the protection.
 *
 * 3. Cleaning text from people (prompts, fix instructions, text read from photos) of invisible characters
 *    that can hide instructions from a human reader.
 *
 * Values are read from process.env on every call, like flags.ts.
 */

const TRUE_VALUES = new Set(["1", "true", "yes", "on"]);

export function isModeAPaused(env: NodeJS.ProcessEnv = process.env): boolean {
  return TRUE_VALUES.has((env.MODE_A_PAUSED ?? "").trim().toLowerCase());
}

/** True when no new model call of Mode A may start: switched off or paused. */
export function isModeAHalted(env: NodeJS.ProcessEnv = process.env): boolean {
  return !isModeAEnabled(env) || isModeAPaused(env);
}

export const DEFAULT_DAILY_USER_CAP_USD = 10;
export const DEFAULT_DAILY_TOTAL_CAP_USD = 50;
export const MAX_DAILY_USER_CAP_USD = 500;
export const MAX_DAILY_TOTAL_CAP_USD = 5000;

function capMicroUsd(raw: string | undefined, fallback: number, ceiling: number): number {
  const n = raw === undefined || raw.trim() === "" ? NaN : Number(raw);
  const usd = Number.isFinite(n) && n > 0 ? Math.min(n, ceiling) : fallback;
  return Math.round(usd * 1_000_000);
}

export function dailyUserCapMicroUsd(env: NodeJS.ProcessEnv = process.env): number {
  return capMicroUsd(env.MODE_A_DAILY_USER_CAP_USD, DEFAULT_DAILY_USER_CAP_USD, MAX_DAILY_USER_CAP_USD);
}

export function dailyTotalCapMicroUsd(env: NodeJS.ProcessEnv = process.env): number {
  return capMicroUsd(env.MODE_A_DAILY_TOTAL_CAP_USD, DEFAULT_DAILY_TOTAL_CAP_USD, MAX_DAILY_TOTAL_CAP_USD);
}

export type DailyVerdict = "ok" | "user_cap" | "total_cap";

/**
 * May a new run start? nextWorstCase is the most the new run may spend (a build's or a fix's own cap),
 * so a run that starts can never take the day past the cap. Zero for a spec call, whose cost is small.
 */
export function dailyVerdict(input: {
  userSpent: number;
  totalSpent: number;
  nextWorstCase: number;
  userCap: number;
  totalCap: number;
}): DailyVerdict {
  const next = Math.max(0, input.nextWorstCase);
  if (input.totalSpent + next > input.totalCap || input.totalSpent >= input.totalCap) return "total_cap";
  if (input.userSpent + next > input.userCap || input.userSpent >= input.userCap) return "user_cap";
  return "ok";
}

/**
 * Invisible characters that can hide text: zero width space, soft hyphen, word joiner and friends, the
 * direction overrides and isolates (the "Trojan Source" trick), the byte order mark, and Unicode tag
 * characters (invisible copies of ASCII that models can still read). Zero width joiner and non-joiner
 * (U+200D, U+200C) are kept: emoji and Urdu or Persian typing need them.
 */
const HIDDEN_CHARS = /[\u00AD\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]|[\u{E0000}-\u{E007F}]/gu;
/** Control characters except tab and new line. */
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function hasHiddenChars(text: string): boolean {
  HIDDEN_CHARS.lastIndex = 0;
  return HIDDEN_CHARS.test(text);
}

/** The text with hidden and control characters removed, carriage returns turned into new lines, trimmed. */
export function cleanPromptText(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(HIDDEN_CHARS, "").replace(CONTROL_CHARS, "").trim();
}
