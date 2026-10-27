import { apiFetch } from "@/lib/api/client";

/**
 * Chat edits, written by hand from backend/src/routes/projectEdit.ts (POST /api/projects/:id/edit)
 * and backend/src/routes/projectEditHistory.ts (GET /api/projects/:id/edits). Keep in step with them.
 * The edit is applied and charged straight away; there is no preview step on the server yet.
 */
export interface EditInput {
  instruction: string;
  /** The revision the person is looking at. A newer one on the server answers 409. */
  baseRevision: number;
}

export interface EditResult {
  success: true;
  /** False when the model found nothing to change: no charge and no new revision. */
  changed: boolean;
  generationId: string;
  projectId: string;
  kind: string;
  revision: number;
  summary: string;
  /** How many small operations were applied. */
  applied: number;
  creditsCharged: number;
  blueprint: unknown;
}

export function editProject(projectId: string, input: EditInput): Promise<EditResult> {
  return apiFetch<EditResult>(`/api/projects/${encodeURIComponent(projectId)}/edit`, { method: "POST", body: input });
}

export interface EditHistoryItem {
  id: string;
  instruction: string;
  summary: string | null;
  model: string | null;
  revision: number | null;
  createdAt: string;
}

export async function fetchEdits(projectId: string, signal?: AbortSignal): Promise<EditHistoryItem[]> {
  const data = await apiFetch<{ success: true; edits: EditHistoryItem[]; hasMore: boolean }>(
    `/api/projects/${encodeURIComponent(projectId)}/edits`,
    { signal },
  );
  return data.edits;
}
