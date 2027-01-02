import type { StoredBuildSpec } from "../spec-schema";
import type { FileProblem, GeneratedFile } from "../validate-files";
import { stepsOf } from "./automation-names";
import { importsOf } from "./web-validate";

/**
 * Checks specific to a generated automation project (phase 16). They only look at lib/steps.ts, the one
 * file the model writes: the files Synkrave writes itself legitimately use fetch and the environment.
 * Text checks only, nothing is run. They catch the common ways to break the rules, not every way: the
 * real guards are the fixed connectors (host allowlist, dry run, clipped replies) and the fixed runner.
 */

const ALLOWED_IMPORT = /^@\/lib\/automation-types$/;

const FORBIDDEN: ReadonlyArray<{ code: string; pattern: RegExp; message: string }> = [
  {
    code: "network_in_step",
    pattern: /\bfetch\s*\(|\baxios\b|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|\bsendBeacon\b/,
    message: "Reaches the network directly. A step may only use ctx.connectors.",
  },
  {
    code: "env_in_step",
    pattern: /\bprocess\s*[.[]|\bimport\.meta\b|\bglobalThis\b/,
    message: "Reads the environment or the global object. A step must not.",
  },
  { code: "unsafe_code", pattern: /\beval\s*\(|\bnew\s+Function\s*\(|\brequire\s*\(/, message: "Uses eval, new Function or require." },
  { code: "timer_in_step", pattern: /\bsetTimeout\b|\bsetInterval\b/, message: "Uses a timer. The runner has its own time limit." },
];

function problem(code: string, message: string, severity: FileProblem["severity"] = "error"): FileProblem {
  return { path: "lib/steps.ts", code, message, severity };
}

export function validateAutomationFiles(files: readonly GeneratedFile[], spec: StoredBuildSpec): FileProblem[] {
  const file = files.find((f) => f.path === "lib/steps.ts");
  if (file === undefined) return [];
  const content = file.content;
  const problems: FileProblem[] = [];

  for (const specifier of importsOf(content)) {
    if (!ALLOWED_IMPORT.test(specifier)) {
      problems.push(problem("unknown_dependency", `Imports "${specifier}". Only "@/lib/automation-types" is allowed here.`));
    }
  }
  for (const rule of FORBIDDEN) {
    if (rule.pattern.test(content)) problems.push(problem(rule.code, rule.message));
  }
  if (!/export\s+const\s+steps\b/.test(content)) {
    problems.push(problem("missing_steps_export", 'Must export "steps".'));
  }

  const planned = stepsOf(spec);
  for (const step of planned) {
    if (!new RegExp(`\\bid\\s*:\\s*["']${step.id}["']`).test(content)) {
      problems.push(problem("missing_step", `Must contain the step with id "${step.id}".`));
    }
    if (step.kind === "unsupported" && !/skipped/.test(content)) {
      problems.push(
        problem("unsupported_not_skipped", `"${step.id}" names a service with no connector. It must return status "skipped".`, "warning"),
      );
    }
    if (
      (step.kind === "slack" ||
        step.kind === "discord" ||
        step.kind === "telegram" ||
        step.kind === "ai" ||
        step.kind === "email" ||
        step.kind === "http") &&
      !new RegExp(`connectors\\s*\\.\\s*${step.kind}\\b`).test(content)
    ) {
      problems.push(problem("connector_not_used", `"${step.id}" should use ctx.connectors.${step.kind}.`, "warning"));
    }
  }
  const known = new Set(planned.map((s) => s.id));
  for (const match of content.matchAll(/\bid\s*:\s*["'](step_[a-z0-9_]+)["']/g)) {
    const id = match[1];
    if (id !== undefined && !known.has(id))
      problems.push(problem("extra_step", `The step "${id}" is not in the spec. Remove it.`, "warning"));
  }
  return problems;
}
