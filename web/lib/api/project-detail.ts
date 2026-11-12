import { ApiError, apiFetch, WEB_CLIENT_HEADER } from "@/lib/api/client";
import type { ProjectStatus } from "@/lib/api/projects";

/**
 * One saved project with its latest blueprint, written by hand from backend/src/routes/projects.ts
 * (GET /api/projects/:id) and backend/src/routes/projectExport.ts (GET /api/projects/:id/export.zip).
 * Keep in step with them. Nothing here is validated at run time yet.
 */
export interface ProjectDetail {
  id: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  /** Null for a project saved in the older format. */
  kind: string | null;
  revision: number | null;
  /** The blueprint as the server stores it. Its shape depends on kind, so it stays loose. */
  blueprint: unknown;
  createdAt: string;
  updatedAt: string;
}

export async function fetchProject(projectId: string, signal?: AbortSignal): Promise<ProjectDetail> {
  const data = await apiFetch<{ success: true; project: ProjectDetail }>(`/api/projects/${encodeURIComponent(projectId)}`, {
    signal,
  });
  return data.project;
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const parsed: unknown = await response.json();
    if (typeof parsed === "object" && parsed !== null && "error" in parsed) {
      const error = (parsed as { error: unknown }).error;
      if (typeof error === "object" && error !== null && "message" in error) {
        const message = (error as { message: unknown }).message;
        if (typeof message === "string" && message !== "") return message;
      }
    }
  } catch {
    // Not JSON. Use the fallback below.
  }
  return "Couldn't download the ZIP. Please try again.";
}

/**
 * Fetches the project as a .zip and returns the file. apiFetch is not used because it expects JSON.
 * Same-origin, so the session cookie goes along. A reading request needs no origin check.
 */
export async function fetchProjectZip(projectId: string): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/export.zip`, {
      method: "GET",
      headers: { [WEB_CLIENT_HEADER]: "web" },
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    throw new ApiError({ status: 0, code: "network_error", message: "Couldn't reach the server. Check your connection." });
  }
  if (!response.ok) {
    throw new ApiError({
      status: response.status,
      code: "export_failed",
      message: await readErrorMessage(response),
    });
  }
  return response.blob();
}

/** Starts a normal browser download of a file that already sits in memory. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  // Give the browser a moment to start the download before the address is released.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
