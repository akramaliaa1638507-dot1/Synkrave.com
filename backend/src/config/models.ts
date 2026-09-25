/**
 * Model catalog for the "Choose a model" picker. The server is the only source of truth for
 * which models exist, which one is recommended, and which are gated as "coming soon" — the
 * client only draws whatever this returns.
 *
 * `id` values are also used as-is by /api/generate to decide which engine actually runs a
 * request (see src/routes/generate.ts) — keep the two in sync.
 */

export type ModelProvider = "fable" | "anthropic" | "google" | "openai";
export type ModelStatus = "active" | "coming_soon";

export interface ModelDefinition {
  readonly id: string;
  readonly label: string;
  readonly provider: ModelProvider;
  readonly status: ModelStatus;
  readonly recommended: boolean;
  /**
   * The exact model string passed to the Anthropic API for this entry. Only present on models
   * this backend can actually call today — never send this to the client (see
   * `listPublicModels`), it's an implementation detail, not something the picker needs.
   */
  readonly apiModelId?: string;
}

export const MODELS: readonly ModelDefinition[] = [
  {
    id: "claude-fable-5.1",
    label: "Claude Fable 5.1",
    provider: "fable",
    status: "active",
    recommended: true,
    apiModelId: "claude-fable-5-1",
  },
  {
    id: "gemini-3-5-pro",
    label: "Gemini 3.5 Pro",
    provider: "google",
    status: "coming_soon",
    recommended: false,
  },
  {
    id: "gpt-6-astra",
    label: "GPT-6 Astra",
    provider: "openai",
    status: "coming_soon",
    recommended: false,
  },
];

const MODEL_BY_ID: ReadonlyMap<string, ModelDefinition> = new Map(
  MODELS.map((model) => [model.id, model]),
);

/** The model /api/generate uses when the client doesn't specify one. */
export const DEFAULT_MODEL_ID: string = MODELS.find((model) => model.recommended)?.id ?? MODELS[0].id;

export type RunnableModel = ModelDefinition & { apiModelId: string };

/**
 * The only function that decides whether /api/generate may actually call a given model id.
 * Unknown ids, `coming_soon` entries, and any entry missing `apiModelId` are all rejected —
 * the last case matters even for an `active` model that hasn't been wired to a real API model
 * string yet, so a config mistake fails closed instead of quietly calling the wrong engine.
 */
export function getRunnableModel(id: unknown): RunnableModel | undefined {
  if (typeof id !== "string") {
    return undefined;
  }
  const model = MODEL_BY_ID.get(id);
  if (model === undefined || model.status !== "active" || !model.apiModelId) {
    return undefined;
  }
  return model as RunnableModel;
}

/** Plain copy safe to send to a client. Strips apiModelId — the client never needs it. */
export function listPublicModels(): Omit<ModelDefinition, "apiModelId">[] {
  return MODELS.map(({ apiModelId: _apiModelId, ...rest }) => rest);
}
