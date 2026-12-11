import { apiFetch } from "@/lib/api/client";
import type { BlueprintKind } from "@/lib/api/templates";

/**
 * What a prompt looks like (website, app, website_app, web_platform, automation or agent), asked of the server
 * before the person presses Generate. Written by hand from backend/src/routes/detectKind.ts. It
 * costs nothing and calls no AI. null means the server is not sure and the person should be asked.
 *
 *   POST /api/generate/detect-kind   { prompt }  ->  { success: true, kind }
 */

/** Shorter prompts are not worth asking about. Keep in step with MIN_DETECT_CHARS in the backend. */
export const MIN_DETECT_CHARS = 12;

const KINDS: readonly string[] = ["website", "automation", "agent", "app", "website_app", "web_platform"];

export async function detectKindRequest(prompt: string, signal?: AbortSignal): Promise<BlueprintKind | null> {
  const data = await apiFetch<{ success: true; kind: string | null }>("/api/generate/detect-kind", {
    method: "POST",
    body: { prompt },
    signal,
  });
  return data.kind !== null && KINDS.includes(data.kind) ? (data.kind as BlueprintKind) : null;
}
