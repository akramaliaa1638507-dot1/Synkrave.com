/**
 * Limits of chat fixes on generated code (phase 17).
 *
 * EVERY NUMBER HERE IS A PLACEHOLDER (a guess), not a measurement, like codegen/limits.ts. Each can be
 * changed in the backend environment:
 *
 *   MODE_A_EDIT_COST_CAP_USD   most one fix request may spend on model calls (upper bound, see job-cost.ts)
 *   MODE_A_MAX_EDITS_PER_JOB   how many fix requests one build may ever have (the fix attempt cap)
 *   MODE_A_EDIT_MAX_TOKENS     output cap of one model call for a fix
 *
 * The same hard ceilings idea as limits.ts: an environment value above a ceiling is ignored.
 */
export const DEFAULT_EDIT_COST_CAP_USD = 0.25;
export const MAX_EDIT_COST_CAP_USD = 2;
export const DEFAULT_MAX_EDITS_PER_JOB = 40;
export const MAX_EDITS_PER_JOB_CEILING = 200;
export const DEFAULT_EDIT_MAX_TOKENS = 4000;
export const MAX_EDIT_TOKENS_CEILING = 16_000;

/** Longest change request. Longer text is refused, not cut. */
export const MAX_INSTRUCTION_CHARS = 1000;
/** Most operations one proposal may hold. */
export const MAX_OPS_PER_EDIT = 8;
/** Most files shown to the model in full, and most characters of them together. */
export const MAX_CONTEXT_FILES = 8;
export const MAX_CONTEXT_CHARS = 60_000;
/** How many times the model may be asked to correct a proposal that does not apply or breaks a check. */
export const MAX_EDIT_REPAIRS = 1;
/** Output cap of the model call timeout, in milliseconds. */
export const EDIT_CALL_TIMEOUT_MS = 120_000;

function positive(raw: string | undefined): number | undefined {
  if (raw === undefined || raw.trim() === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Per model defaults (phase 47b), same reason as the build caps: a repaired Opus fix could pass 0.25. Guesses. */
export const MODEL_EDIT_COST_CAP_USD: Readonly<Record<string, number>> = {
  "claude-opus-5.6": 0.5,
};

export function editCostCapMicroUsd(env: NodeJS.ProcessEnv = process.env, modelId?: string): number {
  const byModel = modelId === undefined ? undefined : MODEL_EDIT_COST_CAP_USD[modelId];
  const usd = Math.min(positive(env.MODE_A_EDIT_COST_CAP_USD) ?? byModel ?? DEFAULT_EDIT_COST_CAP_USD, MAX_EDIT_COST_CAP_USD);
  return Math.round(usd * 1_000_000);
}

/** The largest fix cap any model can have. Used where the model is not known yet. */
export function highestEditCostCapMicroUsd(env: NodeJS.ProcessEnv = process.env): number {
  return Math.max(editCostCapMicroUsd(env), ...Object.keys(MODEL_EDIT_COST_CAP_USD).map((id) => editCostCapMicroUsd(env, id)));
}

export function maxEditsPerJob(env: NodeJS.ProcessEnv = process.env): number {
  const n = positive(env.MODE_A_MAX_EDITS_PER_JOB);
  return n === undefined ? DEFAULT_MAX_EDITS_PER_JOB : Math.min(Math.floor(n), MAX_EDITS_PER_JOB_CEILING);
}

export function editMaxTokens(env: NodeJS.ProcessEnv = process.env): number {
  const n = positive(env.MODE_A_EDIT_MAX_TOKENS);
  return n === undefined ? DEFAULT_EDIT_MAX_TOKENS : Math.min(Math.floor(n), MAX_EDIT_TOKENS_CEILING);
}
