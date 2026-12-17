import type { ExportFile } from "../lib/export-bundle";
import type { FileMap } from "./generator";
import { FILE_LIMITS } from "./limits";
import { isSafePath } from "./validate-files";
import type { BuildTarget } from "./spec-schema";

/**
 * What a finished build turns into when it leaves Synkrave (phase 18): the file list for the ZIP download,
 * the GitHub push and the Vercel deploy, plus what the customer still has to do before the project works.
 * Pure: no database, no network, no clock. The same files always give the same bundle, so a second push only
 * commits what changed.
 *
 * - synkrave.json at the root is the marker the GitHub push looks for before it will write into an
 *   existing repository (lib/github-push.ts), so an export can never mix into somebody's unrelated project.
 * - The environment variable list is read from the project's own .env.example. Keys and secrets are NEVER
 *   sent through Synkrave: the customer sets them in their own host (Vercel) after the first deploy.
 * - Warnings come from facts Synkrave can check before the customer finds out the hard way. Today: a cron
 *   schedule that runs more than once a day. Vercel's Hobby plan refuses to deploy that (checked in
 *   Vercel's documentation on 2026-12-08).
 */

export const MARKER_FILE = "synkrave.json";

export interface EnvVar {
  name: string;
  /** The comment above the variable in .env.example, or "". */
  note: string;
  /** True when the project does not work without it. */
  required: boolean;
}

export interface BuildExport {
  slug: string;
  files: ExportFile[];
  totalBytes: number;
  envVars: EnvVar[];
  warnings: string[];
}

export class BuildExportError extends Error {
  readonly code: "nothing_to_export" | "export_too_large";

  constructor(code: BuildExportError["code"], message: string) {
    super(message);
    this.name = "BuildExportError";
    this.code = code;
  }
}

/** Lowercase, ASCII, hyphen separated: safe as a repository name and a folder name. */
export function slugOfName(value: string, fallback = "synkrave-project"): string {
  const slug = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return slug === "" ? fallback : slug;
}

/** Variables read from .env.example: NAME=value lines, with the comment lines just above as the note. */
export function parseEnvExample(content: string | undefined): Array<{ name: string; note: string }> {
  if (content === undefined) return [];
  const vars: Array<{ name: string; note: string }> = [];
  let comments: string[] = [];
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "") {
      comments = [];
    } else if (trimmed.startsWith("#")) {
      comments.push(trimmed.replace(/^#+\s*/, ""));
    } else {
      const match = /^([A-Z][A-Z0-9_]*)=/.exec(trimmed);
      if (match?.[1] !== undefined) vars.push({ name: match[1], note: comments.join(" ").slice(0, 200) });
      comments = [];
    }
  }
  return vars;
}

/** Which variables the project cannot run without, decided from the files it actually has. */
function requiredNames(target: BuildTarget, files: FileMap): Set<string> {
  const required = new Set<string>();
  if (target === "agent") required.add("ANTHROPIC_API_KEY");
  const paths = Object.keys(files);
  if (paths.some((p) => p.startsWith("app/api/trigger/"))) required.add("WEBHOOK_SECRET");
  if (paths.some((p) => p.startsWith("app/api/cron/"))) required.add("CRON_SECRET");
  return required;
}

/** True when a five-field cron expression can fire more than once a day (minute or hour is not one plain number). */
export function cronRunsMoreThanDaily(expression: string): boolean {
  const fields = expression.trim().split(/\s+/);
  if (fields.length !== 5) return true;
  const plain = (field: string | undefined) => field !== undefined && /^\d+$/.test(field);
  return !(plain(fields[0]) && plain(fields[1]));
}

function cronWarnings(files: FileMap): string[] {
  const raw = files["vercel.json"];
  if (raw === undefined) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  const crons = (parsed as { crons?: unknown }).crons;
  if (!Array.isArray(crons)) return [];
  const frequent = crons.filter(
    (c): c is { path: string; schedule: string } =>
      typeof c?.schedule === "string" && typeof c?.path === "string" && cronRunsMoreThanDaily(c.schedule),
  );
  if (frequent.length === 0) return [];
  return [
    `This project has a schedule that runs more than once a day (${frequent.map((c) => c.schedule).join(", ")}). Vercel's free Hobby plan only allows schedules that run once a day, and a deployment with a more frequent one fails there. Use a Pro plan or change the schedule in vercel.json.`,
  ];
}

export function buildExportOf(input: { jobId: string; target: BuildTarget; appName: string; files: FileMap }): BuildExport {
  const slug = slugOfName(input.appName);
  const paths = Object.keys(input.files).sort();
  if (paths.length === 0) throw new BuildExportError("nothing_to_export", "This build has no files to export.");
  if (paths.length > FILE_LIMITS.maxFiles) throw new BuildExportError("export_too_large", "This build has too many files to export.");

  const files: ExportFile[] = paths.map((path) => ({ path, content: input.files[path] as string }));
  const marker = JSON.stringify({ exportedBy: "synkrave", mode: "build", target: input.target, jobId: input.jobId }, null, 2) + "\n";
  if (!(MARKER_FILE in input.files)) files.push({ path: MARKER_FILE, content: marker });

  let totalBytes = 0;
  for (const file of files) {
    if (!isSafePath(file.path) && file.path !== MARKER_FILE)
      throw new BuildExportError("nothing_to_export", "A file in this build has a path that cannot be exported.");
    totalBytes += Buffer.byteLength(file.content, "utf8");
  }
  if (totalBytes > FILE_LIMITS.maxTotalChars * 4) throw new BuildExportError("export_too_large", "This build is too large to export.");

  const required = requiredNames(input.target, input.files);
  const envVars = parseEnvExample(input.files[".env.example"]).map((v) => ({ ...v, required: required.has(v.name) }));
  return { slug, files, totalBytes, envVars, warnings: cronWarnings(input.files) };
}
