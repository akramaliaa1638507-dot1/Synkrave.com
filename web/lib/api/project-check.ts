import { apiFetch } from "@/lib/api/client";
import type { EditPreview } from "@/lib/api/project-edit";

/**
 * The server's health check and the paid fix preview, written by hand from
 * backend/src/routes/projectCheck.ts (GET /api/projects/:id/check) and
 * backend/src/routes/projectFixPreview.ts (POST /api/projects/:id/fix/preview). Keep in step with them.
 *
 * The check is free and runs on every plan. The fix works like a chat edit: a preview first
 * (nothing saved, no credits taken), then Accept or Reject through lib/api/project-edit.ts.
 */

/** How many problems one fix run works on. Same number as MAX_FIX_ISSUES in the backend. */
export const FIX_BATCH_SIZE = 8;

export type CheckSeverity = "error" | "warning";

export interface CheckIssue {
  id: string;
  code: string;
  severity: CheckSeverity;
  collection: string | null;
  itemId: string | null;
  message: string;
}

export interface ProjectCheck {
  success: true;
  projectId: string;
  kind: string;
  /** The version that was checked. A fix has to be asked for against this same version. */
  revision: number;
  errors: number;
  warnings: number;
  /** Problems found before the list was capped. */
  total: number;
  truncated: boolean;
  /** Errors first, then warnings. */
  issues: CheckIssue[];
}

export function fetchCheck(projectId: string, signal?: AbortSignal): Promise<ProjectCheck> {
  return apiFetch<ProjectCheck>(`/api/projects/${encodeURIComponent(projectId)}/check`, { signal });
}

export interface FixPreviewInput {
  /** The revision the person is looking at. A newer one on the server answers 409 revision_conflict. */
  baseRevision: number;
}

/** The same body as a chat edit preview, plus the ids of the problems this run worked on. */
export interface FixPreview extends EditPreview {
  issueIds: string[];
}

export function previewFix(projectId: string, input: FixPreviewInput): Promise<FixPreview> {
  return apiFetch<FixPreview>(`/api/projects/${encodeURIComponent(projectId)}/fix/preview`, { method: "POST", body: input });
}
