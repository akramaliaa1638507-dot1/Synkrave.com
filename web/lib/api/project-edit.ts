import { apiFetch } from "@/lib/api/client";

/**
 * Chat edits, written by hand from backend/src/routes/projectEditPreview.ts (the preview, estimate,
 * accept and reject routes) and backend/src/routes/projectEditHistory.ts (GET /api/projects/:id/edits).
 * Keep in step with them.
 *
 * An edit is two steps. A preview runs the model and shows the result: nothing is saved and no
 * credits are taken. Accept saves it and takes the credits. Reject drops it.
 */
export interface EditInput {
  instruction: string;
  /** The revision the person is looking at. A newer one on the server answers 409 revision_conflict. */
  baseRevision: number;
}

export interface EditEstimate {
  success: true;
  /** The most the edit can cost. The real price is shown with the preview. */
  maxCredits: number;
  balance: number;
  enough: boolean;
}

export function estimateEdit(projectId: string, instruction: string, signal?: AbortSignal): Promise<EditEstimate> {
  return apiFetch<EditEstimate>(`/api/projects/${encodeURIComponent(projectId)}/edit/estimate`, {
    method: "POST",
    body: { instruction },
    signal,
  });
}

export interface EditPreview {
  success: true;
  /** False when the model found nothing to change: no proposal, no charge. */
  changed: boolean;
  proposalId: string | null;
  projectId: string;
  kind: string;
  baseRevision: number;
  /** The version the project gets if the change is accepted. */
  revision: number;
  summary: string;
  /** How many small operations the change is made of. */
  applied: number;
  /** What Accept will take. */
  credits: number;
  /** ISO time after which Accept is refused. Null when there is no proposal. */
  expiresAt: string | null;
  blueprint: unknown;
}

export function previewEdit(projectId: string, input: EditInput): Promise<EditPreview> {
  return apiFetch<EditPreview>(`/api/projects/${encodeURIComponent(projectId)}/edit/preview`, { method: "POST", body: input });
}

export interface EditAccepted {
  success: true;
  /** True when this proposal had already been saved: nothing was saved or charged this time. */
  replayed: boolean;
  generationId: string;
  projectId: string;
  kind: string;
  revision: number;
  summary: string;
  creditsCharged: number;
  blueprint: unknown;
}

export function acceptEdit(proposalId: string): Promise<EditAccepted> {
  return apiFetch<EditAccepted>(`/api/edit-proposals/${encodeURIComponent(proposalId)}/accept`, { method: "POST" });
}

export interface EditRejected {
  success: true;
  status: "rejected" | "stale" | "expired";
}

export function rejectEdit(proposalId: string): Promise<EditRejected> {
  return apiFetch<EditRejected>(`/api/edit-proposals/${encodeURIComponent(proposalId)}/reject`, { method: "POST" });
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
