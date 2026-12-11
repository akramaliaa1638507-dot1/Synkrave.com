import type { AgentBlueprint } from "../db/schema/agent-blueprint";
import type { AppBlueprint } from "../db/schema/app-blueprint";
import type { WebPlatformBlueprint } from "../db/schema/web-platform-blueprint";
import type { WebsiteAppBlueprint } from "../db/schema/website-app-blueprint";
import type { AutomationBlueprint } from "../db/schema/automation-blueprint";
import type { Blueprint } from "../db/schema/blueprint";
import type { WebsiteBlueprint } from "../db/schema/website-blueprint";
import { agentDocs } from "./export-docs-agent";
import { appDocs, webPlatformDocs, websiteAppDocs } from "./export-docs-app";
import { automationDocs } from "./export-docs-automation";
import { legacyDocs } from "./export-docs-legacy";
import { websiteDocs } from "./export-docs-website";
import {
  assembleBundle,
  buildExportBundle,
  type ExportBundle,
  type ExportFile,
  type ExportInput,
  type ExportKind,
} from "./export-bundle";
import { bullets } from "./export-markdown";

/**
 * The export every target should use: the core bundle (README, blueprint.json, synkrave.json,
 * .gitignore from export-bundle.ts) plus the documentation files for the project's category.
 *
 *   buildProjectExport({ projectName, blueprint }) -> ExportBundle
 *
 * ZIP download, GitHub, Bitbucket and Deploy all call this one function, so they always
 * produce the same files. Pure and deterministic, like the core bundle.
 */

/** Which extra files a category adds. One entry per kind, so a fourth category is one line. */
function extraFiles(kind: ExportKind, doc: Record<string, unknown>): ExportFile[] {
  switch (kind) {
    case "website":
      return websiteDocs(doc as unknown as WebsiteBlueprint);
    case "automation":
      return automationDocs(doc as unknown as AutomationBlueprint);
    case "agent":
      return agentDocs(doc as unknown as AgentBlueprint);
    case "app":
      return appDocs(doc as unknown as AppBlueprint);
    case "website_app":
      return websiteAppDocs(doc as unknown as WebsiteAppBlueprint);
    case "web_platform":
      return webPlatformDocs(doc as unknown as WebPlatformBlueprint);
    case "legacy":
      return legacyDocs(doc as unknown as Blueprint);
  }
}

const README_ANCHOR = "## Keeping it up to date";

/** Adds a "Documentation" section to the README so the new files are easy to find. */
function withDocumentationLinks(readme: string, extra: ExportFile[]): string {
  const links = extra
    .filter((file) => file.path !== ".env.example")
    .map((file) => `[\`${file.path}\`](${file.path})`);
  if (links.length === 0) {
    return readme;
  }

  const hasEnv = extra.some((file) => file.path === ".env.example");
  const section = [
    "## Documentation",
    "",
    bullets(links),
    ...(hasEnv ? ["", "`.env.example` lists the settings and secrets this project needs. Copy it to `.env` and fill it in."] : []),
    "",
    "",
  ].join("\n");

  return readme.includes(README_ANCHOR)
    ? readme.replace(README_ANCHOR, `${section}${README_ANCHOR}`)
    : `${readme}\n${section}`;
}

export function buildProjectExport(input: ExportInput): ExportBundle {
  const base = buildExportBundle(input);
  const extra = extraFiles(base.kind, input.blueprint as Record<string, unknown>);
  if (extra.length === 0) {
    return base;
  }

  const files = base.files.map((file) =>
    file.path === "README.md" ? { ...file, content: withDocumentationLinks(file.content, extra) } : file,
  );
  return assembleBundle(base.slug, base.kind, [...files, ...extra]);
}
