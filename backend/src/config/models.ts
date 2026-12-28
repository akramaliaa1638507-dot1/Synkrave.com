/**
 * Model catalog for the "Choose a model" picker. The server is the only source of truth for
 * which models exist, which one is recommended, and which are gated as "coming soon" — the
 * client only draws whatever this returns.
 *
 * `id` values are also used as-is by /api/generate to decide which engine actually runs a
 * request (see src/routes/generate.ts) — keep the two in sync.
 *
 * Pricing: every model that can run carries its own API `rates` here (USD per million tokens).
 * The credit charge for any run is computed from the tokens it used and these rates (see
 * src/lib/edit-pricing.ts), so the same markup applies to every model automatically. A model
 * with no `rates`, or whose provider has no engine in this backend yet, is NOT runnable
 * (getRunnableModel returns undefined), so a config mistake fails closed instead of running
 * at a guessed price or on the wrong engine.
 */

export type ModelProvider = "fable" | "anthropic" | "google" | "openai";
export type ModelStatus = "active" | "coming_soon";

/** Official API prices in USD per 1,000,000 tokens. */
export interface ModelRates {
  readonly inputUsdPerMTok: number;
  readonly outputUsdPerMTok: number;
}

export interface ModelDefinition {
  readonly id: string;
  readonly label: string;
  readonly provider: ModelProvider;
  readonly status: ModelStatus;
  readonly recommended: boolean;
  /**
   * The exact model string passed to the provider's API for this entry. Only present on models
   * this backend can actually call today — never send this to the client (see
   * `listPublicModels`), it's an implementation detail, not something the picker needs.
   */
  readonly apiModelId?: string;
  /**
   * API prices for this model. Required for a model to be runnable. Never sent to the client.
   * Copy the numbers from the provider's official pricing page.
   */
  readonly rates?: ModelRates;
  /**
   * True when the model can read pictures sent with a request (used by POST
   * /api/generate/read-images). Missing means false. The web app greys out the camera for a
   * model without it, and the server checks it again (getImageReadModel).
   */
  readonly supportsImages?: boolean;
  /**
   * Plan tiers allowed to use this model. Missing means every tier. Enforced by the server
   * (modelAllowedFor), and the picker only lists what the signed-in plan can use.
   */
  readonly allowedTiers?: readonly PlanTier[];
}

/** The plan tiers, as the database names them. Kept as plain strings to avoid a circular import. */
export type PlanTier = "free" | "starter" | "pro" | "elite" | "enterprise";

/**
 * Providers this backend has an engine for today. lib/anthropic.ts and lib/blueprint-edit.ts
 * call the Anthropic SDK only, so a model of any other provider must not run, even if it is
 * marked active and has an apiModelId. Add a provider here only together with its engine.
 */
export const IMPLEMENTED_PROVIDERS: readonly ModelProvider[] = ["fable", "anthropic"];

// Listed cheapest first: the picker and the plan cards show this order.
export const MODELS: readonly ModelDefinition[] = [
  {
    id: "claude-haiku-5.5",
    label: "Claude Haiku 5.5",
    provider: "anthropic",
    status: "active",
    recommended: false,
    allowedTiers: ["free", "starter", "pro", "elite", "enterprise"],
    apiModelId: "claude-haiku-5-5",
    // Official API prices (up to 100,000 input tokens): $0.10 per million input, $0.50 per million output.
    rates: { inputUsdPerMTok: 0.1, outputUsdPerMTok: 0.5 },
    supportsImages: true,
  },
  {
    id: "claude-sonnet-5.6",
    label: "Claude Sonnet 5.6",
    provider: "anthropic",
    status: "active",
    recommended: false,
    allowedTiers: ["starter", "pro", "elite", "enterprise"],
    apiModelId: "claude-sonnet-5-6",
    // Official API prices from platform.claude.com pricing page: $2 per million input tokens,
    // $10 per million output tokens.
    rates: { inputUsdPerMTok: 2, outputUsdPerMTok: 10 },
    supportsImages: true,
  },
  {
    id: "claude-opus-5.6",
    label: "Claude Opus 5.6",
    provider: "anthropic",
    status: "active",
    recommended: true,
    allowedTiers: ["starter", "pro", "elite", "enterprise"],
    apiModelId: "claude-opus-5-6",
    // Official API prices from platform.claude.com pricing page: $4 per million input tokens,
    // $20 per million output tokens. Newer tokenizer: about 30% more tokens for the same text.
    rates: { inputUsdPerMTok: 4, outputUsdPerMTok: 20 },
    supportsImages: true,
  },
  {
    id: "claude-fable-5.2",
    label: "Claude Fable 5.2",
    provider: "anthropic",
    status: "active",
    recommended: false,
    allowedTiers: ["pro", "elite", "enterprise"],
    apiModelId: "claude-fable-5-2",
    // Official API prices from platform.claude.com pricing page: $8 per million input tokens,
    // $40 per million output tokens.
    rates: { inputUsdPerMTok: 8, outputUsdPerMTok: 40 },
    supportsImages: true,
  },
];

const MODEL_BY_ID: ReadonlyMap<string, ModelDefinition> = new Map(MODELS.map((model) => [model.id, model]));

/** The model /api/generate uses when the client doesn't specify one. */
export const DEFAULT_MODEL_ID: string = MODELS.find((model) => model.recommended)?.id ?? MODELS[0].id;

/** The model a plan starts with when the app does not name one, shown as recommended. */
const PLAN_DEFAULT_MODEL_ID: Partial<Record<PlanTier, string>> = {
  free: "claude-haiku-5.5",
  starter: "claude-sonnet-5.6",
  pro: "claude-opus-5.6",
  elite: "claude-fable-5.2",
  enterprise: "claude-fable-5.2",
};

export function defaultModelFor(tier: PlanTier): string {
  const preferred = PLAN_DEFAULT_MODEL_ID[tier];
  return preferred !== undefined && modelAllowedFor(preferred, tier) ? preferred : DEFAULT_MODEL_ID;
}

export type RunnableModel = ModelDefinition & { apiModelId: string; rates: ModelRates };

/**
 * The only function that decides whether /api/generate may actually call a given model id.
 * Unknown ids, `coming_soon` entries, entries missing `apiModelId` or `rates`, and entries whose
 * provider has no engine yet are all rejected, so a config mistake fails closed instead of
 * quietly calling the wrong engine or charging at a guessed price.
 */
export function getRunnableModel(id: unknown): RunnableModel | undefined {
  if (typeof id !== "string") {
    return undefined;
  }
  const model = MODEL_BY_ID.get(id);
  if (model === undefined || model.status !== "active" || !model.apiModelId || !model.rates) {
    return undefined;
  }
  if (!IMPLEMENTED_PROVIDERS.includes(model.provider)) {
    return undefined;
  }
  return model as RunnableModel;
}

/**
 * Like getRunnableModel, but the model must also be able to read pictures. Everything else
 * (unknown id, coming soon, no rates, no engine) is rejected the same way.
 */
export function getImageReadModel(id: unknown): RunnableModel | undefined {
  const model = getRunnableModel(id);
  return model !== undefined && model.supportsImages === true ? model : undefined;
}

/** The configured API rates for an exact provider model string, or undefined if there are none. */
export function getRatesByApiModelId(apiModelId: string): ModelRates | undefined {
  return MODELS.find((model) => model.apiModelId === apiModelId)?.rates;
}

/** Plain copy safe to send to a client. Strips apiModelId and rates — the client never needs them. */
/** True when this plan tier may use the model. A model with no allowedTiers is open to every tier. */
export function modelAllowedFor(id: unknown, tier: PlanTier): boolean {
  const model = typeof id === "string" ? MODEL_BY_ID.get(id) : undefined;
  if (model === undefined) return false;
  return model.allowedTiers === undefined || model.allowedTiers.includes(tier);
}

export type PublicModel = Omit<ModelDefinition, "apiModelId" | "rates" | "allowedTiers"> & {
  /** 1 (cheapest) to 4. The rates themselves stay on the server. */
  readonly costLevel?: number;
  /** Set when this person's plan can't use the model: the lowest plan that can. */
  readonly requiredPlan?: PlanTier;
};

/** The free plan sees every model, with the ones it can't use marked. Paid plans see only their own. */
export function listPublicModels(tier?: PlanTier): PublicModel[] {
  const planDefault = tier === undefined ? DEFAULT_MODEL_ID : defaultModelFor(tier);
  return MODELS.filter((model) => tier === undefined || tier === "free" || modelAllowedFor(model.id, tier)).map(
    ({ apiModelId: _apiModelId, rates, allowedTiers, ...rest }) => ({
      ...rest,
      costLevel:
        rates === undefined
          ? undefined
          : rates.outputUsdPerMTok <= 1
            ? 1
            : rates.outputUsdPerMTok <= 10
              ? 2
              : rates.outputUsdPerMTok <= 20
                ? 3
                : 4,
      recommended: rest.id === planDefault,
      ...(tier === "free" && !modelAllowedFor(rest.id, tier) ? { requiredPlan: allowedTiers?.[0] } : {}),
    }),
  );
}
