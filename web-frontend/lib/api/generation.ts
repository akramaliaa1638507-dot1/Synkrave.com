import { ApiError, apiFetch } from "@/lib/api/client";
import type { BlueprintKind } from "@/lib/api/templates";

/**
 * The async generation API, written by hand from backend/src/routes/generateAsync.ts. Keep in step
 * with it. Nothing here is validated at run time yet.
 *
 *   POST /api/generate/start        answers 202 at once; the work runs in Inngest
 *   GET  /api/generate/:id/status   pending, failed (credit already refunded) or completed
 */
export interface StartGenerationInput {
  templateId: string;
  /** Only for a describe-your-own template. */
  prompt?: string | undefined;
  /** The blueprint category. Null means an older server without categories. */
  kind: BlueprintKind | null;
  /** A model id from GET /api/models. Left out, the server uses its default (the recommended one). */
  model?: string | undefined;
}

export interface StartGenerationResponse {
  success: true;
  generationId: string;
  status: "pending";
  model: string;
  pollAfterMs: number;
}

export type GenerationStatusResponse =
  | { success: true; status: "pending"; generationId: string; createdAt: string }
  | { success: false; status: "failed"; generationId: string; message: string }
  | {
      success: true;
      status: "completed";
      generationId: string;
      model: string;
      /** False when the model answered but the blueprint failed the server's checks. */
      usable: boolean;
      schemaVersion?: 2;
      kind?: BlueprintKind;
      blueprint: unknown;
    };

export function startGeneration(input: StartGenerationInput, signal?: AbortSignal): Promise<StartGenerationResponse> {
  const body: Record<string, unknown> = { templateId: input.templateId };
  if (input.prompt !== undefined) body.prompt = input.prompt;
  if (input.kind !== null) body.schemaVersion = 2;
  if (input.model !== undefined) body.model = input.model;
  return apiFetch<StartGenerationResponse>("/api/generate/start", { method: "POST", body, signal });
}

export function fetchGenerationStatus(generationId: string, signal?: AbortSignal): Promise<GenerationStatusResponse> {
  return apiFetch<GenerationStatusResponse>(`/api/generate/${encodeURIComponent(generationId)}/status`, { signal });
}

/** A sentence that is safe to show a person. Server messages are used for 4xx answers. */
export function describeGenerationError(error: unknown): string {
  if (!(error instanceof ApiError)) return "Something went wrong. Please try again.";
  if (error.status === 0) return "Couldn't reach the server. Check your connection and try again.";
  if (error.code === "generation_in_progress") {
    return "A generation is already running. Wait for it to finish, then try again.";
  }
  if (error.status === 429) {
    const wait = error.retryAfterSeconds;
    return wait !== undefined ? `Too many requests. Try again in ${wait} seconds.` : "Too many requests. Try again in a moment.";
  }
  if (error.status >= 500 && error.code !== "generation_queue_unavailable" && error.code !== "ai_unavailable" && !error.code.endsWith("_upstream_error")) {
    return "Something went wrong on our side. Please try again in a moment.";
  }
  return error.message;
}
