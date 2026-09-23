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
}

export const MODELS: readonly ModelDefinition[] = [
  {
    id: "claude-fable-5.1",
    label: "Claude Fable 5.1",
    provider: "fable",
    status: "active",
    recommended: true,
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

/** Plain copy safe to send to a client. */
export function listPublicModels(): ModelDefinition[] {
  return MODELS.map((model) => ({ ...model }));
}
