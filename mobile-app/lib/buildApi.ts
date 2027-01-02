import { Platform } from "react-native";
import { ApiError } from "./api";
import { authedJson, authedRequest } from "./authedFetch";
import type { GitExportOptions, GitExportResult } from "./gitApi";
import { projectZipFileName } from "./projectExport";
import type { VercelDeployment, VercelDeployResult } from "./vercelApi";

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

export interface CapabilityReport {
  works: string[];
  demoOnly: string[];
  notSupported: string[];
}

/** Makes the short spec (one paid AI call), asks the person, then queues the build. Null means they said no. */
export async function startBuildFromPrompt(
  prompt: string,
  model: string | undefined,
  confirm: (report: CapabilityReport) => Promise<boolean>,
): Promise<string | null> {
  const spec = (await authedJson("POST", "/api/build/spec", model === undefined ? { prompt } : { prompt, model })) as { id: string; capabilities?: CapabilityReport };
  if (spec.capabilities !== undefined && !(await confirm(spec.capabilities))) return null;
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

export type FixStatus = "proposed" | "accepted" | "rejected" | "undone" | "failed";

export interface Fix {
  id: string;
  status: FixStatus;
  instruction: string;
  summary: string | null;
  note: string | null;
  changes: { path: string; action: "created" | "changed" | "deleted" }[];
  error?: { code: string | null; message: string | null };
  decidedAt: string | null;
}

const editsPath = (jobId: string) => `/api/build/jobs/${encodeURIComponent(jobId)}/edits`;

export async function fetchFixes(jobId: string): Promise<{ fixes: Fix[]; fixesLeft: number }> {
  const data = (await authedJson("GET", editsPath(jobId))) as { editsLeft: number; edits: Fix[] };
  return { fixes: data.edits, fixesLeft: data.editsLeft };
}

/** One paid AI call. Nothing changes in the files until the person accepts. */
export async function proposeFix(jobId: string, instruction: string): Promise<void> {
  await authedJson("POST", editsPath(jobId), { instruction });
}

export async function decideFix(jobId: string, fixId: string, action: "accept" | "reject" | "undo"): Promise<void> {
  await authedJson("POST", `${editsPath(jobId)}/${encodeURIComponent(fixId)}/${action}`, {});
}

export interface EnvVar {
  name: string;
  note: string;
  required: boolean;
}

export interface ExportExtras {
  envVars: EnvVar[];
  warnings: string[];
}

const jobPath = (jobId: string) => `/api/build/jobs/${encodeURIComponent(jobId)}`;

/** Pushes the build to the person's own GitHub. Bitbucket is not available for builds. */
export async function pushBuildToGithub(jobId: string, options: GitExportOptions): Promise<{ result: GitExportResult } & ExportExtras> {
  const body: GitExportOptions = {};
  if (options.repo !== undefined && options.repo.trim() !== "") body.repo = options.repo.trim();
  if (options.visibility !== undefined) body.visibility = options.visibility;
  return (await authedJson("POST", `${jobPath(jobId)}/export/github`, body)) as { result: GitExportResult } & ExportExtras;
}

export async function deployBuild(jobId: string): Promise<{ result: VercelDeployResult } & ExportExtras> {
  return (await authedJson("POST", `${jobPath(jobId)}/deploy/vercel`, {})) as { result: VercelDeployResult } & ExportExtras;
}

export async function fetchBuildDeployment(jobId: string, deploymentId: string): Promise<VercelDeployment> {
  const data = (await authedJson("GET", `${jobPath(jobId)}/deploy/vercel/${encodeURIComponent(deploymentId)}`)) as { result: VercelDeployment };
  return data.result;
}

export async function fetchDeployErrors(jobId: string, deploymentId: string): Promise<string[]> {
  const data = (await authedJson("GET", `${jobPath(jobId)}/deploy/vercel/${encodeURIComponent(deploymentId)}/errors`)) as { lines: string[] };
  return data.lines;
}

/** Browser only, the same limit as the project ZIP: the phone app has no file saving module. */
export async function downloadBuildZip(jobId: string, name: string): Promise<"downloaded" | "unsupported"> {
  if (Platform.OS !== "web" || typeof document === "undefined") return "unsupported";
  const response = await authedRequest("GET", `${jobPath(jobId)}/export.zip`);
  const url = URL.createObjectURL(await response.blob());
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = projectZipFileName(name);
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return "downloaded";
}
