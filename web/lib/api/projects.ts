import { apiFetch } from "@/lib/api/client";
import type { BlueprintKind } from "@/lib/api/templates";

/**
 * Saved projects, written by hand from backend/src/routes/projects.ts. Keep in step with it.
 * Nothing here is validated at run time yet.
 *
 *   GET   /api/projects?status=active|archived   newest first, up to 100
 *   PATCH /api/projects/:id                      rename, archive or restore
 */
export type ProjectStatus = "active" | "archived";

export interface ProjectSummary {
  id: string;
  name: string;
  status: ProjectStatus;
  /** Null for a project saved in the older format, which cannot be edited. */
  kind: BlueprintKind | null;
  revision: number | null;
  createdAt: string;
  updatedAt: string;
}

export async function fetchProjects(status: ProjectStatus, signal?: AbortSignal): Promise<ProjectSummary[]> {
  const data = await apiFetch<{ success: true; projects: ProjectSummary[] }>(`/api/projects?status=${status}`, { signal });
  return data.projects;
}

/** Archiving hides a project from the Active tab and blocks edits until it is restored. */
export async function updateProjectStatus(projectId: string, status: ProjectStatus): Promise<void> {
  await apiFetch<unknown>(`/api/projects/${encodeURIComponent(projectId)}`, { method: "PATCH", body: { status } });
}

/**
 * Saves a finished generation as a project (POST /api/projects). Safe to repeat: when the run
 * already has a project, the server answers with that one and creates nothing new.
 */
export async function createProjectFromGeneration(generationId: string, signal?: AbortSignal): Promise<{ id: string }> {
  const data = await apiFetch<{ success: true; created: boolean; project: { id: string } }>("/api/projects", {
    method: "POST",
    body: { generationId },
    signal,
  });
  return { id: data.project.id };
}
