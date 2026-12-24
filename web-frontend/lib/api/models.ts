import { apiFetch } from "@/lib/api/client";

/**
 * What GET /api/models returns, written by hand from backend/src/config/models.ts and
 * backend/src/routes/model.ts. The server owns which models exist, which one is recommended and
 * which are "coming soon". This app never hardcodes a model id or a label.
 */
export interface ModelDefinition {
  id: string;
  label: string;
  provider: "anthropic" | "google" | "openai" | "fable";
  status: "active" | "coming_soon";
  recommended: boolean;
  /** Can read photos. Missing or false: the camera is switched off for this model. */
  supportsImages?: boolean;
  /** Set when the person's plan can't use this model: the lowest plan that can. */
  /** 1 (cheapest) to 4, from the server's own rates. */
  costLevel?: number;
  requiredPlan?: "starter" | "pro" | "elite" | "enterprise";
}

export interface ModelCatalog {
  models: ModelDefinition[];
}

export function fetchModels(signal?: AbortSignal): Promise<ModelCatalog> {
  return apiFetch<ModelCatalog>("/api/models", { signal });
}
