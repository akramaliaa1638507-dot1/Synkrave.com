import { DEFAULT_MODEL_ID, getRunnableModel, type RunnableModel } from "../config/models";

/**
 * Which model Mode A uses (phase 10). Rates are NOT kept here: a model must be a runnable entry of
 * config/models.ts, the only place that holds prices.
 *
 *   MODE_A_MODEL_ID        the model that writes code. Default: the same default as Mode B.
 *   MODE_A_SMALL_MODEL_ID  a cheaper model for small edits (used from phase 15). Default: the main one.
 *
 * Both are public model ids as listed in config/models.ts. To use a model that is not there yet
 * (for example a newer or cheaper one) the owner first adds it to config/models.ts with rates copied
 * from the provider's pricing page. That list is shared with Mode B, so adding a model there is a
 * decision of its own (open decision 13). Nothing here adds one.
 */
export function resolveBuildModel(env: NodeJS.ProcessEnv = process.env): RunnableModel | undefined {
  return getRunnableModel(env.MODE_A_MODEL_ID?.trim() || DEFAULT_MODEL_ID);
}

export function resolveSmallEditModel(env: NodeJS.ProcessEnv = process.env): RunnableModel | undefined {
  const small = env.MODE_A_SMALL_MODEL_ID?.trim();
  return small ? (getRunnableModel(small) ?? resolveBuildModel(env)) : resolveBuildModel(env);
}
