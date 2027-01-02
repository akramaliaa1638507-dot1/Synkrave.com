import { ApiError, WEB_CLIENT_HEADER, apiFetch } from "@/lib/api/client";
import type { GitProvider, GitPushOptions, GitPushResult } from "@/lib/api/git";
import type { VercelDeployment } from "@/lib/api/vercel";

/**
 * Mode A builds (a real working project made from a description), written by hand from
 * backend/src/routes/build.ts (POST /api/build/spec, POST /api/build/start, GET /api/build/jobs/:id and
 * /file), buildList.ts (GET /api/build/builds), buildEdits.ts (the chat fixes), buildExport.ts (ZIP, GitHub,
 * Vercel) and buildPricing.ts (GET /api/build/pricing). Keep in step with them.
 *
 * All of these answer 404 for anyone who is not a Mode A tester, so the app never needs a separate "is it on"
 * call: GET /api/build/pricing is used as the probe (see hooks/use-build.ts).
 */

export type BuildTarget = "web" | "expo" | "agent" | "automation";
export type BuildStatus = "pending" | "running" | "completed" | "failed";

export interface BuildSummary {
  id: string;
  target: BuildTarget;
  status: BuildStatus;
  name: string;
  createdAt: string;
  completedAt: string | null;
}

export async function fetchBuilds(signal?: AbortSignal): Promise<BuildSummary[]> {
  const data = await apiFetch<{ success: true; builds: BuildSummary[] }>("/api/build/builds", { signal });
  return data.builds;
}

/** True when the person may use Mode A. A 404 (switch off, or not a tester) is the normal "no". */
export async function probeModeA(signal?: AbortSignal): Promise<boolean> {
  try {
    await apiFetch<{ success: true }>("/api/build/pricing", { signal });
    return true;
  } catch (error) {
    if (error instanceof ApiError) return false;
    throw error;
  }
}

export interface BuildSpecSummary {
  id: string;
  appName: string;
}

/** What the build will do, shown before any credits are reserved. */
export interface CapabilityReport {
  works: string[];
  demoOnly: string[];
  notSupported: string[];
}

/** The short spec the AI makes from the description. One paid AI call. */
export async function createBuildSpec(prompt: string, model?: string): Promise<{ specId: string; capabilities?: CapabilityReport }> {
  const data = await apiFetch<{ success: true; id: string; capabilities?: CapabilityReport }>("/api/build/spec", {
    method: "POST",
    body: model === undefined ? { prompt } : { prompt, model },
  });
  return { specId: data.id, capabilities: data.capabilities };
}

export async function fetchBuildSpec(specId: string, signal?: AbortSignal): Promise<BuildSpecSummary> {
  const data = await apiFetch<{ success: true; id: string; spec: { app_name?: unknown } }>(`/api/build/spec/${encodeURIComponent(specId)}`, { signal });
  const name = data.spec.app_name;
  return { id: data.id, appName: typeof name === "string" && name.trim() !== "" ? name : "Untitled build" };
}

export async function startBuild(specId: string): Promise<{ jobId: string }> {
  const data = await apiFetch<{ success: true; jobId: string }>("/api/build/start", { method: "POST", body: { specId } });
  return { jobId: data.jobId };
}

export interface BuildFileInfo {
  path: string;
  bytes: number;
  groupKey: string;
}

export interface BuildJob {
  id: string;
  specId: string;
  target: BuildTarget;
  status: BuildStatus;
  stage: string;
  groupsDone: number;
  groupsTotal: number;
  files: BuildFileInfo[];
  error?: { code: string | null; message: string | null };
  createdAt: string;
  completedAt: string | null;
}

/** A failed build answers 200 with success false (the build did fail, the request did not), so the body is read as it is. */
export async function fetchBuild(jobId: string, signal?: AbortSignal): Promise<BuildJob> {
  return apiFetch<BuildJob>(`/api/build/jobs/${encodeURIComponent(jobId)}`, { signal });
}

export async function fetchBuildFile(jobId: string, path: string, signal?: AbortSignal): Promise<string> {
  const data = await apiFetch<{ success: true; content: string }>(`/api/build/jobs/${encodeURIComponent(jobId)}/file?path=${encodeURIComponent(path)}`, { signal });
  return data.content;
}

// ---------------------------------------------------------------------------------------------
// Chat fixes
// ---------------------------------------------------------------------------------------------

export type FixStatus = "proposed" | "accepted" | "rejected" | "undone" | "failed";

export interface FixChange {
  path: string;
  action: "created" | "changed" | "deleted";
}

export interface Fix {
  id: string;
  status: FixStatus;
  instruction: string;
  summary: string | null;
  note: string | null;
  changes: FixChange[];
  error?: { code: string | null; message: string | null };
  createdAt: string;
  decidedAt: string | null;
}

export async function fetchFixes(jobId: string, signal?: AbortSignal): Promise<{ fixes: Fix[]; fixesLeft: number }> {
  const data = await apiFetch<{ success: true; editsLeft: number; edits: Fix[] }>(`/api/build/jobs/${encodeURIComponent(jobId)}/edits`, { signal });
  return { fixes: data.edits, fixesLeft: data.editsLeft };
}

export async function proposeFix(jobId: string, instruction: string): Promise<Fix> {
  const data = await apiFetch<{ success: true; edit: Fix }>(`/api/build/jobs/${encodeURIComponent(jobId)}/edits`, { method: "POST", body: { instruction } });
  return data.edit;
}

export async function decideFix(jobId: string, fixId: string, action: "accept" | "reject" | "undo"): Promise<Fix> {
  const data = await apiFetch<{ success: true; edit: Fix }>(
    `/api/build/jobs/${encodeURIComponent(jobId)}/edits/${encodeURIComponent(fixId)}/${action}`,
    { method: "POST", body: {} },
  );
  return data.edit;
}

// ---------------------------------------------------------------------------------------------
// Taking a build out: ZIP, GitHub, Vercel
// ---------------------------------------------------------------------------------------------

export interface EnvVar {
  name: string;
  note: string;
  required: boolean;
}

/** Fetches the build as a .zip. apiFetch is not used because it expects JSON. */
export async function fetchBuildZip(jobId: string): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch(`/api/build/jobs/${encodeURIComponent(jobId)}/export.zip`, {
      method: "GET",
      headers: { [WEB_CLIENT_HEADER]: "web" },
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    throw new ApiError({ status: 0, code: "network_error", message: "Couldn't reach the server. Check your connection." });
  }
  if (!response.ok) {
    let message = "Couldn't download the ZIP. Please try again.";
    try {
      const body: unknown = await response.json();
      const text = (body as { error?: { message?: unknown } }).error?.message;
      if (typeof text === "string") message = text;
    } catch {
      // Not JSON. Keep the fallback.
    }
    throw new ApiError({ status: response.status, code: "export_failed", message });
  }
  return response.blob();
}

export interface ExportExtras {
  envVars: EnvVar[];
  warnings: string[];
}

/** Pushes the build to the person's own GitHub. Bitbucket is not available for builds yet. */
export async function pushBuildToGit(jobId: string, provider: GitProvider, options: GitPushOptions): Promise<{ result: GitPushResult } & ExportExtras> {
  if (provider !== "github") {
    throw new ApiError({ status: 422, code: "provider_not_supported", message: "Builds can be pushed to GitHub for now. Bitbucket is not available for builds yet." });
  }
  const body: GitPushOptions = {};
  if (options.repo !== undefined && options.repo.trim() !== "") body.repo = options.repo.trim();
  if (options.visibility !== undefined) body.visibility = options.visibility;
  const data = await apiFetch<{ success: true; result: GitPushResult; envVars: EnvVar[]; warnings: string[] }>(
    `/api/build/jobs/${encodeURIComponent(jobId)}/export/github`,
    { method: "POST", body },
  );
  return { result: data.result, envVars: data.envVars, warnings: data.warnings };
}

export async function deployBuildToVercel(jobId: string): Promise<{ deployment: VercelDeployment } & ExportExtras> {
  const data = await apiFetch<{ success: true; result: VercelDeployment & { projectName: string }; envVars: EnvVar[]; warnings: string[] }>(
    `/api/build/jobs/${encodeURIComponent(jobId)}/deploy/vercel`,
    { method: "POST", body: {} },
  );
  const { deploymentId, url, state, ready } = data.result;
  return { deployment: { deploymentId, url, state, ready }, envVars: data.envVars, warnings: data.warnings };
}

export async function fetchBuildDeployment(jobId: string, deploymentId: string): Promise<VercelDeployment> {
  const data = await apiFetch<{ success: true; result: VercelDeployment }>(
    `/api/build/jobs/${encodeURIComponent(jobId)}/deploy/vercel/${encodeURIComponent(deploymentId)}`,
  );
  const { url, state, ready } = data.result;
  return { deploymentId: data.result.deploymentId, url, state, ready };
}

/** The build log lines that explain why a deployment failed. */
export async function fetchDeployErrors(jobId: string, deploymentId: string): Promise<string[]> {
  const data = await apiFetch<{ success: true; lines: string[] }>(
    `/api/build/jobs/${encodeURIComponent(jobId)}/deploy/vercel/${encodeURIComponent(deploymentId)}/errors`,
  );
  return data.lines;
}
