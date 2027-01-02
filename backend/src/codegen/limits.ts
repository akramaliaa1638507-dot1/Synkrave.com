/**
 * Limits of the code generation pipeline (phase 10).
 *
 * EVERY NUMBER HERE IS A PLACEHOLDER (a guess), not a measurement. They are safe-side defaults so a
 * job cannot run away before the phase 8 measurements exist. Each can be changed in the backend
 * environment without a deploy of new code:
 *
 *   MODE_A_JOB_COST_CAP_USD    most one build job may spend on model calls (upper bound, see job-cost.ts)
 *   MODE_A_MAX_FIX_ATTEMPTS    how many times the model may be asked to repair files that fail validation
 *   MODE_A_GROUP_MAX_TOKENS    output cap of one model call (one group of files)
 *
 * Read from process.env on every call, like codegen/flags.ts.
 */
export const DEFAULT_JOB_COST_CAP_USD = 1.5;
export const DEFAULT_MAX_FIX_ATTEMPTS = 2;
export const DEFAULT_GROUP_MAX_TOKENS = 16_000;

/** Hard ceilings: an environment value above these is ignored, so a typo cannot remove the protection. */
export const MAX_JOB_COST_CAP_USD = 20;
export const MAX_FIX_ATTEMPTS_CEILING = 5;
export const MAX_GROUP_TOKENS_CEILING = 32_000;

/** A plan (one job) may have at most this many groups, and so at most this many model calls to write files. */
export const MAX_GROUPS = 12;

/** A job still pending or running after this long is failed by the next status read. */
export const STALE_JOB_MS = 20 * 60 * 1000;

/** Per-call limits in milliseconds. The function limit is 300 s (vercel.json), so a call gets less than that. */
export const GROUP_CALL_TIMEOUT_MS = 240_000;

function positive(raw: string | undefined): number | undefined {
  if (raw === undefined || raw.trim() === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/**
 * Per model defaults (phase 44): one cap for every model stopped expensive models midway.
 * Guesses until real builds are measured (phase 48). Other models keep DEFAULT_JOB_COST_CAP_USD.
 */
export const MODEL_JOB_COST_CAP_USD: Readonly<Record<string, number>> = {
  "claude-opus-5.6": 2.5,
};

/** MODE_A_JOB_COST_CAP_USD, when set, applies to every model. */
export function jobCostCapMicroUsd(env: NodeJS.ProcessEnv = process.env, modelId?: string): number {
  const byModel = modelId === undefined ? undefined : MODEL_JOB_COST_CAP_USD[modelId];
  const usd = Math.min(positive(env.MODE_A_JOB_COST_CAP_USD) ?? byModel ?? DEFAULT_JOB_COST_CAP_USD, MAX_JOB_COST_CAP_USD);
  return Math.round(usd * 1_000_000);
}

/** The largest cap any model can have. Used where the model is not known yet. */
export function highestJobCostCapMicroUsd(env: NodeJS.ProcessEnv = process.env): number {
  return Math.max(jobCostCapMicroUsd(env), ...Object.keys(MODEL_JOB_COST_CAP_USD).map((id) => jobCostCapMicroUsd(env, id)));
}

export function maxFixAttempts(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.MODE_A_MAX_FIX_ATTEMPTS;
  if (raw === undefined || raw.trim() === "") return DEFAULT_MAX_FIX_ATTEMPTS;
  const n = Number(raw);
  // Zero is allowed (no repairs at all).
  return Number.isInteger(n) && n >= 0 ? Math.min(n, MAX_FIX_ATTEMPTS_CEILING) : DEFAULT_MAX_FIX_ATTEMPTS;
}

export function groupMaxTokens(env: NodeJS.ProcessEnv = process.env): number {
  const n = positive(env.MODE_A_GROUP_MAX_TOKENS);
  return n === undefined ? DEFAULT_GROUP_MAX_TOKENS : Math.min(Math.floor(n), MAX_GROUP_TOKENS_CEILING);
}

/** Limits on a stored file set. */
export const FILE_LIMITS = {
  maxFiles: 60,
  maxFileChars: 100_000,
  maxTotalChars: 600_000,
  maxPathChars: 200,
} as const;
