import type { StoredBuildSpec } from "../spec-schema";
import type { FileProblem, GeneratedFile } from "../validate-files";
import { agentToolsOf, toolHasOutsideEffect } from "./agent-names";
import { camelOf } from "./web-names";
import { importsOf } from "./web-validate";

/**
 * Checks specific to a generated agent project (phase 15). They only look at the two files the model
 * writes (lib/tools.ts and lib/knowledge.ts): the files Synkrave writes itself legitimately use fetch and
 * the environment. The point is the tool rule of version 1: a tool reads sample data or computes, and
 * does nothing outside the chat. Text checks only, nothing is run. They catch the common ways to break
 * that rule, not every way: the real guard is the small fixed prompt plus the fact that tool results are
 * treated as data by the loop.
 */

const MODEL_FILES = new Set(["lib/tools.ts", "lib/knowledge.ts"]);
const ALLOWED_IMPORT = /^@\/lib\/(?:agent-types|types|knowledge)$/;

const FORBIDDEN: ReadonlyArray<{ code: string; pattern: RegExp; message: string }> = [
  {
    code: "network_in_tool",
    pattern: /\bfetch\s*\(|\baxios\b|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|\bsendBeacon\b/,
    message: "Makes a network request. Tools may only use sample data in this version.",
  },
  {
    code: "env_in_tool",
    pattern: /\bprocess\s*[.[]|\bimport\.meta\b|\bglobalThis\b/,
    message: "Reads the environment or the global object. Tools must not.",
  },
  { code: "unsafe_code", pattern: /\beval\s*\(|\bnew\s+Function\s*\(|\brequire\s*\(/, message: "Uses eval, new Function or require." },
  { code: "timer_in_tool", pattern: /\bsetTimeout\b|\bsetInterval\b/, message: "Uses a timer. Tools must return at once." },
];

function problem(path: string, code: string, message: string, severity: FileProblem["severity"] = "error"): FileProblem {
  return { path, code, message, severity };
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function validateAgentFiles(files: readonly GeneratedFile[], spec: StoredBuildSpec): FileProblem[] {
  const problems: FileProblem[] = [];
  const byPath = new Map(files.map((f) => [f.path, f.content]));

  for (const { path, content } of files) {
    if (!MODEL_FILES.has(path)) continue;
    for (const specifier of importsOf(content)) {
      if (!ALLOWED_IMPORT.test(specifier)) {
        problems.push(
          problem(
            path,
            "unknown_dependency",
            `Imports "${specifier}". Only "@/lib/agent-types", "@/lib/types" and "@/lib/knowledge" are allowed here.`,
          ),
        );
      }
    }
    for (const rule of FORBIDDEN) {
      if (rule.pattern.test(content)) problems.push(problem(path, rule.code, rule.message));
    }
  }

  const tools = byPath.get("lib/tools.ts");
  if (tools !== undefined) {
    if (!/export\s+const\s+tools\b/.test(tools)) {
      problems.push(problem("lib/tools.ts", "missing_tools_export", 'Must export "tools".'));
    }
    const planned = agentToolsOf(spec);
    for (const tool of planned) {
      if (!new RegExp(`name\\s*:\\s*["'\`]${escapeRegex(tool.name)}["'\`]`).test(tools)) {
        problems.push(problem("lib/tools.ts", "missing_tool", `Must contain the tool named "${tool.name}".`));
      }
      if (toolHasOutsideEffect(tool) && !/demo only/i.test(tools)) {
        problems.push(
          problem(
            "lib/tools.ts",
            "effect_not_labelled",
            `"${tool.name}" sounds like it acts outside the chat. Its result must start with "Demo only:".`,
            "warning",
          ),
        );
      }
    }
    const declared = [...tools.matchAll(/\bname\s*:\s*["']([a-zA-Z0-9_-]+)["']/g)].map((m) => m[1]);
    const known = new Set(planned.map((t) => t.name));
    for (const name of declared) {
      if (name !== undefined && !known.has(name)) {
        problems.push(problem("lib/tools.ts", "extra_tool", `The tool "${name}" is not in the spec. Remove it.`, "warning"));
      }
    }
  }

  const knowledge = byPath.get("lib/knowledge.ts");
  if (knowledge !== undefined) {
    for (const dataType of spec.data_types) {
      const name = `${camelOf(dataType.id)}Rows`;
      if (!new RegExp(`export\\s+const\\s+${name}\\b`).test(knowledge)) {
        problems.push(problem("lib/knowledge.ts", "missing_data_export", `Must export "${name}".`));
      }
    }
  }
  return problems;
}
