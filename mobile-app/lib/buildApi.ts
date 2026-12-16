import { ApiError } from "./api";
import { authedJson } from "./authedFetch";

/**
 * Mode A builds (testers only). Mirrors web-frontend/lib/api/build.ts and backend/src/routes/build*.ts.
 * Every route answers 404 for non-testers, so the pricing route doubles as the "may I use it" probe.
 */

export type BuildTarget = "web" | "expo" | "agent" | "automation";
export type BuildStatus = "pending" | "running" | "completed" | "failed";

export interface BuildSummary {
  id: string;
  target: BuildTarget;
  status: BuildStatus;
  name: string;
  createdAt: string;
}

export interface BuildJob {
  id: string;
  specId: string;
  target: BuildTarget;
  status: BuildStatus;
  groupsDone: number;
  groupsTotal: number;
  files: { path: string; bytes: number }[];
  error?: { code: string | null; message: string | null };
}

export const TARGET_LABEL: Record<BuildTarget, string> = {
  web: "Website",
  expo: "Mobile app",
  agent: "AI agent",
  automation: "Automation",
};

export async function probeModeA(): Promise<boolean> {
  try {
    await authedJson("GET", "/api/build/pricing");
    return true;
  } catch (error) {
    if (error instanceof ApiError) return false;
    throw error;
  }
}

export async function fetchBuilds(): Promise<BuildSummary[]> {
  const data = (await authedJson("GET", "/api/build/builds")) as { builds: BuildSummary[] };
  return data.builds;
}

/** Makes the short spec (one paid AI call), then queues the build. */
export async function startBuildFromPrompt(prompt: string, model?: string): Promise<string> {
  const spec = (await authedJson("POST", "/api/build/spec", model === undefined ? { prompt } : { prompt, model })) as { id: string };
  const job = (await authedJson("POST", "/api/build/start", { specId: spec.id })) as { jobId: string };
  return job.jobId;
}

export async function fetchBuild(jobId: string): Promise<BuildJob> {
  return (await authedJson("GET", `/api/build/jobs/${encodeURIComponent(jobId)}`)) as BuildJob;
}

export async function fetchBuildName(specId: string): Promise<string> {
  const data = (await authedJson("GET", `/api/build/spec/${encodeURIComponent(specId)}`)) as { spec: { app_name?: unknown } };
  const name = data.spec.app_name;
  return typeof name === "string" && name.trim() !== "" ? name : "Untitled build";
}

export async function fetchBuildFile(jobId: string, path: string): Promise<string> {
  const data = (await authedJson("GET", `/api/build/jobs/${encodeURIComponent(jobId)}/file?path=${encodeURIComponent(path)}`)) as { content: string };
  return data.content;
}
