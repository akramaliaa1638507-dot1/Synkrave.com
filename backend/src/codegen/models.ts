import { DEFAULT_MODEL_ID, defaultModelFor, getRunnableModel, modelAllowedFor, type PlanTier, type RunnableModel } from "../config/models";

/**
 * Which model Mode A uses (phase 10). Rates are NOT kept here: a model must be a runnable entry of
 * config/models.ts, the only place that holds prices.
 *
 *   MODE_A_MODEL_ID        the model that writes code. When set, it overrides everyone's own choice.
 *   MODE_A_SMALL_MODEL_ID  a cheaper model for small edits (used from phase 15). Default: the main one.
 *
 * Both are public model ids as listed in config/models.ts. To use a model that is not there yet
 * (for example a newer or cheaper one) the owner first adds it to config/models.ts with rates copied
 * from the provider's pricing page. That list is shared with Mode B, so adding a model there is a
 * decision of its own (open decision 13). Nothing here adds one.
 */
/** What the person picked (on the spec, or the model that built the job). */
export interface ModelChoice {
  modelId: string;
  tier: PlanTier;
}

/** Order: MODE_A_MODEL_ID (the owner's override), then the person's own choice, then their plan's default. */
export function resolveBuildModel(env: NodeJS.ProcessEnv = process.env, choice?: ModelChoice): RunnableModel | undefined {
  const override = env.MODE_A_MODEL_ID?.trim();
  if (override) return getRunnableModel(override);
  if (choice === undefined) return getRunnableModel(DEFAULT_MODEL_ID);
  const picked = modelAllowedFor(choice.modelId, choice.tier) ? getRunnableModel(choice.modelId) : undefined;
  return picked ?? getRunnableModel(defaultModelFor(choice.tier));
}

export function resolveSmallEditModel(env: NodeJS.ProcessEnv = process.env, choice?: ModelChoice): RunnableModel | undefined {
  const small = env.MODE_A_SMALL_MODEL_ID?.trim();
  return small ? (getRunnableModel(small) ?? resolveBuildModel(env, choice)) : resolveBuildModel(env, choice);
}
