import type { BlueprintKind } from "../db/schema/blueprint-common";
import { KIND_COLLECTIONS, blueprintKindOf } from "../db/schema/blueprint-kinds";

/**
 * Export bundle: the one in-memory file tree every export target consumes.
 *
 * Phase 3 Task 1 (GitHub / Bitbucket export, Deploy, ZIP download) all start from the same
 * place: "what files does this project turn into?". This module answers that question and
 * nothing else. It is pure: no database, no network, no clock, no randomness. The same
 * blueprint always produces byte-identical files, so a second push to a repository only
 * commits what actually changed.
 *
 *   buildExportBundle({ projectName, blueprint }) -> { slug, kind, files, totalBytes }
 *
 * Later steps plug into the bundle without changing it:
 *   ZIP writer         turns bundle.files into a .zip stream
 *   GitHub / Bitbucket pushes bundle.files as one commit
 *   Deploy             uploads bundle.files to the host
 *   Per-category docs  extra files per kind, added where marked below
 *
 * Every path is validated here (relative, forward slashes, no "..", no duplicates), so the
 * targets never have to defend against a zip-slip or a path that escapes the repository.
 */

export type ExportKind = BlueprintKind | "legacy";

export interface ExportFile {
  /** Relative, forward-slash path such as "README.md" or "docs/pages.md". */
  path: string;
  content: string;
}

export interface ExportBundle {
  /** URL and repository safe name, e.g. "acme-store". */
  slug: string;
  kind: ExportKind;
  files: ExportFile[];
  totalBytes: number;
}

export interface ExportInput {
  projectName: string;
  /** A stored blueprint: legacy v1 (no `kind`) or a v2 category blueprint. */
  blueprint: unknown;
}

export const EXPORT_FORMAT_VERSION = 1;

export const EXPORT_LIMITS = {
  maxFiles: 200,
  maxPathLength: 200,
  maxFileBytes: 1_000_000,
  maxTotalBytes: 5_000_000,
  maxSlugLength: 48,
} as const;

export class ExportBundleError extends Error {
  readonly code: "invalid_blueprint" | "invalid_path" | "duplicate_path" | "bundle_too_large";

  constructor(code: ExportBundleError["code"], message: string) {
    super(message);
    this.name = "ExportBundleError";
    this.code = code;
  }
}

const KIND_LABELS: Record<ExportKind, string> = {
  website: "Website Blueprint",
  automation: "AI Automation Blueprint",
  agent: "AI Agent Blueprint",
  app: "Mobile App Blueprint",
  website_app: "Website + App Blueprint",
  web_platform: "Web Platform Blueprint",
  legacy: "App Blueprint (v1)",
};

/** Top-level collections of the legacy v1 blueprint, which has no registry entry. */
const LEGACY_COLLECTIONS = ["entities", "apis", "pages", "user_flows"] as const;

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

/* -------------------------------------------------------------------------- */
/* Names and paths                                                            */
/* -------------------------------------------------------------------------- */

/** Lowercase, ASCII, hyphen-separated. Safe as a repository name and as a folder name. */
export function slugifyName(value: string, fallback: string = "synkrave-project"): string {
  const slug = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, EXPORT_LIMITS.maxSlugLength)
    .replace(/-+$/g, "");
  return slug === "" ? fallback : slug;
}

/** True for a plain relative path. Dotfiles such as ".gitignore" are allowed on purpose. */
export function isSafeExportPath(path: string): boolean {
  if (path === "" || path.length > EXPORT_LIMITS.maxPathLength) return false;
  if (path.startsWith("/") || path.includes("\\") || /[\u0000-\u001f\u007f]/.test(path)) return false;
  return path.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

/** One line of display text: no control characters, collapsed whitespace, capped length. */
function cleanLine(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.replace(CONTROL_CHARS, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

/* -------------------------------------------------------------------------- */
/* Bundle assembly and validation                                             */
/* -------------------------------------------------------------------------- */

/** Validates paths, rejects duplicates and enforces size limits. Every bundle goes through this. */
export function assembleBundle(slug: string, kind: ExportKind, files: ExportFile[]): ExportBundle {
  if (files.length > EXPORT_LIMITS.maxFiles) {
    throw new ExportBundleError("bundle_too_large", `An export can hold at most ${EXPORT_LIMITS.maxFiles} files.`);
  }

  const seen = new Set<string>();
  let totalBytes = 0;

  for (const file of files) {
    if (!isSafeExportPath(file.path)) {
      throw new ExportBundleError("invalid_path", `Unsafe export path: ${file.path.slice(0, 80)}`);
    }
    // Case-insensitive on purpose: Windows and macOS checkouts treat "Readme.md" and "README.md" as one file.
    const key = file.path.toLowerCase();
    if (seen.has(key)) {
      throw new ExportBundleError("duplicate_path", `Duplicate export path: ${file.path}`);
    }
    seen.add(key);

    const bytes = Buffer.byteLength(file.content, "utf8");
    if (bytes > EXPORT_LIMITS.maxFileBytes) {
      throw new ExportBundleError("bundle_too_large", `${file.path} is too large to export.`);
    }
    totalBytes += bytes;
  }

  if (totalBytes > EXPORT_LIMITS.maxTotalBytes) {
    throw new ExportBundleError("bundle_too_large", "This project is too large to export.");
  }

  return { slug, kind, files, totalBytes };
}

/* -------------------------------------------------------------------------- */
/* Common files (every category gets these)                                   */
/* -------------------------------------------------------------------------- */

function exportKindOf(doc: Record<string, unknown>): ExportKind {
  return blueprintKindOf(doc) ?? "legacy";
}

function toJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function collectionCounts(doc: Record<string, unknown>, kind: ExportKind): Array<[string, number]> {
  const names: readonly string[] = kind === "legacy" ? LEGACY_COLLECTIONS : KIND_COLLECTIONS[kind];
  return names.map((name) => [name, Array.isArray(doc[name]) ? (doc[name] as unknown[]).length : 0]);
}

function buildReadme(appName: string, kind: ExportKind, doc: Record<string, unknown>): string {
  const summary = cleanLine(doc.summary, 500);
  const counts = collectionCounts(doc, kind)
    .map(([name, count]) => `- ${name.replace(/_/g, " ")}: ${count}`)
    .join("\n");

  const lines = [
    `# ${appName}`,
    "",
    summary === "" ? `A ${KIND_LABELS[kind]} generated with Synkrave.` : summary,
    "",
    `**Type:** ${KIND_LABELS[kind]}`,
    "",
    "## What's inside",
    "",
    "- `blueprint.json` is the complete, machine-readable blueprint. It is the source of truth.",
    "- `synkrave.json` records which export format and blueprint version produced these files.",
    "",
    "## Blueprint at a glance",
    "",
    counts,
    "",
    "## Keeping it up to date",
    "",
    "Edit the project in Synkrave and export again. Each export rewrites these files, so make",
    "manual changes in a separate branch or folder if you want to keep them.",
    "",
    "---",
    "",
    "Generated by [Synkrave](https://synkrave.com).",
    "",
  ];
  return lines.join("\n");
}

const GITIGNORE = [
  "# Dependencies and build output",
  "node_modules/",
  "dist/",
  "build/",
  ".vercel/",
  "",
  "# Secrets. Never commit real credentials.",
  ".env",
  ".env.*",
  "!.env.example",
  "",
  "# Editor and OS files",
  ".DS_Store",
  ".idea/",
  ".vscode/",
  "",
].join("\n");

/* -------------------------------------------------------------------------- */
/* Public entry point                                                         */
/* -------------------------------------------------------------------------- */

export function buildExportBundle(input: ExportInput): ExportBundle {
  const raw = input.blueprint;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new ExportBundleError("invalid_blueprint", "This project has no blueprint to export.");
  }
  const doc = raw as Record<string, unknown>;

  const appName = cleanLine(doc.app_name, 80);
  if (appName === "") {
    throw new ExportBundleError("invalid_blueprint", "This blueprint has no name, so it can't be exported.");
  }

  const kind = exportKindOf(doc);
  const slug = slugifyName(cleanLine(input.projectName, 120) || appName);

  const files: ExportFile[] = [
    { path: "README.md", content: buildReadme(appName, kind, doc) },
    { path: "blueprint.json", content: toJson(doc) },
    {
      path: "synkrave.json",
      content: toJson({
        exportFormat: EXPORT_FORMAT_VERSION,
        generator: "synkrave",
        kind,
        appName,
        schemaVersion: typeof doc.schema_version === "number" ? doc.schema_version : 1,
        revision: typeof doc.revision === "number" ? doc.revision : null,
      }),
    },
    { path: ".gitignore", content: GITIGNORE },
  ];

  // Per-category files (docs/, .env.example, a deployable site) are added here in later steps.

  return assembleBundle(slug, kind, files);
}
