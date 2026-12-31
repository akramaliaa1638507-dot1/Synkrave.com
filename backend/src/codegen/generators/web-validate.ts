import type { FileProblem, GeneratedFile } from "../validate-files";
import type { StoredBuildSpec } from "../spec-schema";
import { ACCOUNT_PATHS } from "./web-accounts";
import { camelOf } from "./web-names";

/**
 * Checks specific to a generated Next.js site (phase 11), on top of the general file checks. They
 * look for the mistakes that make `next build` fail or break the "no backend" promise. They read text
 * only, nothing is run: a real build in the preview machine is the final word.
 */

const ALLOWED_IMPORT = /^(?:\.{1,2}\/|@\/|next(?:\/|$)|react(?:\/|$)|react-dom(?:\/|$))/;
const IMPORT_FROM = /(?:^|[\n;])\s*(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]/g;
const IMPORT_BARE = /(?:^|[\n;])\s*import\s*['"]([^'"]+)['"]/g;
const IMPORT_DYNAMIC = /\b(?:import|require)\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

const HOOKS = /\buse(?:State|Effect|LayoutEffect|Reducer|Ref|Context|Memo|Callback|Transition|Router|Pathname|SearchParams|Params)\s*\(/;
const HANDLERS = /\bon(?:Click|Change|Submit|Input|KeyDown|KeyUp|Focus|Blur|MouseEnter|MouseLeave)\s*=\s*\{/;

function problem(path: string, code: string, message: string, severity: FileProblem["severity"] = "error"): FileProblem {
  return { path, code, message, severity };
}

export function hasUseClient(source: string): boolean {
  let rest = source.trimStart();
  for (;;) {
    if (rest.startsWith("//")) {
      rest = rest.slice(rest.indexOf("\n") === -1 ? rest.length : rest.indexOf("\n") + 1).trimStart();
    } else if (rest.startsWith("/*")) {
      const end = rest.indexOf("*/");
      rest = (end === -1 ? "" : rest.slice(end + 2)).trimStart();
    } else {
      break;
    }
  }
  return /^(['"])use client\1/.test(rest);
}

export function importsOf(source: string): string[] {
  const found = new Set<string>();
  for (const pattern of [IMPORT_FROM, IMPORT_BARE, IMPORT_DYNAMIC]) {
    for (const match of source.matchAll(pattern)) {
      if (match[1] !== undefined) found.add(match[1]);
    }
  }
  return [...found];
}

const NEEDS_DEFAULT = (path: string) =>
  /^app\/(?:.+\/)?page\.tsx$/.test(path) || path === "components/SiteHeader.tsx" || path === "components/SiteFooter.tsx";

export function validateWebFiles(files: readonly GeneratedFile[], spec: StoredBuildSpec): FileProblem[] {
  const problems: FileProblem[] = [];
  const byPath = new Map(files.map((f) => [f.path, f.content]));

  for (const { path, content } of files) {
    if (!/\.(?:ts|tsx)$/.test(path)) continue;
    // Synkrave's own account code. The model cannot plan or edit these paths.
    if (spec.accounts.needs_login && (ACCOUNT_PATHS as readonly string[]).includes(path)) continue;

    for (const specifier of importsOf(content)) {
      if (!ALLOWED_IMPORT.test(specifier)) {
        problems.push(
          problem(path, "unknown_dependency", `Imports "${specifier}". Only next, react, react-dom and project files are allowed.`),
        );
      }
    }

    const client = hasUseClient(content);
    if (path.endsWith(".tsx") && !client && (HOOKS.test(content) || HANDLERS.test(content))) {
      problems.push(problem(path, "needs_use_client", 'Uses state, effects or event handlers but does not start with "use client".'));
    }
    if (client && /export\s+(?:const|async\s+function|function)\s+(?:metadata|generateMetadata)\b/.test(content)) {
      problems.push(problem(path, "client_metadata", 'A file with "use client" cannot export metadata.'));
    }
    if (NEEDS_DEFAULT(path) && !/export\s+default\b/.test(content)) {
      problems.push(problem(path, "missing_default_export", "This file needs a default export."));
    }
    if (/\bfetch\s*\(\s*['"`]https?:/.test(content) || /\baxios\b/.test(content) || /\bXMLHttpRequest\b/.test(content)) {
      problems.push(problem(path, "external_request", "Makes a network request. This site has no backend."));
    }
    if (/\beval\s*\(|new\s+Function\s*\(/.test(content)) {
      problems.push(problem(path, "unsafe_code", "Uses eval or new Function."));
    }
    if (/\bdangerouslySetInnerHTML\b/.test(content)) {
      problems.push(problem(path, "unsafe_html", "Uses dangerouslySetInnerHTML.", "warning"));
    }
    if (/^\s*['"]use server['"]/m.test(content)) {
      problems.push(problem(path, "server_action", "Uses a server action. This site has no backend.", "warning"));
    }
    if (/\bsrc\s*=\s*["']https?:\/\//.test(content)) {
      problems.push(problem(path, "remote_image", "Loads a resource from another site.", "warning"));
    }
    if (/\bprocess\.env\.(?!NODE_ENV\b)/.test(content)) {
      problems.push(problem(path, "env_use", "Reads an environment variable. This site needs none.", "warning"));
    }
  }

  // lib/data.ts must export every array the pages were told about.
  const dataFile = byPath.get("lib/data.ts");
  if (dataFile !== undefined) {
    for (const dataType of spec.data_types) {
      const name = `${camelOf(dataType.id)}Rows`;
      if (!new RegExp(`export\\s+const\\s+${name}\\b`).test(dataFile)) {
        problems.push(problem("lib/data.ts", "missing_data_export", `Must export "${name}".`));
      }
    }
  }
  return problems;
}
