import { findUnreachableSteps, type AutomationBlueprint } from "../db/schema/automation-blueprint";
import type { ExportFile } from "./export-bundle";
import { bullets, cell, code, field, heading, line, page, plain, table } from "./export-markdown";

/**
 * Docs for an automation blueprint:
 *   docs/flow.md          a diagram of the whole flow, then triggers and every step in order
 *   docs/integrations.md  connected apps and the error-handling rules
 *   .env.example          one empty line per variable. It never contains a value.
 */

type Step = AutomationBlueprint["steps"][number];

/** Text for a Mermaid label. Quotes and angle brackets are the characters that break a diagram. */
function diagramLabel(value: unknown): string {
  const text = plain(value, 60).replace(/["<>`]/g, "'");
  return text === "" ? "Untitled" : text;
}

function stepNode(step: Step): string {
  const label = diagramLabel(step.name);
  if (step.type === "condition") return `${step.id}{"${label}"}`;
  if (step.type === "stop") return `${step.id}(["${label}"])`;
  return `${step.id}["${label}"]`;
}

function diagram(doc: AutomationBlueprint): string {
  const lines = ["flowchart TD"];
  for (const trigger of doc.triggers ?? []) {
    lines.push(`  ${trigger.id}(["${diagramLabel(trigger.name)}"]) --> ${trigger.starts_at}`);
  }
  for (const step of doc.steps ?? []) {
    lines.push(`  ${stepNode(step)}`);
    if (step.next) lines.push(`  ${step.id} --> ${step.next}`);
    for (const branch of step.branches ?? []) {
      lines.push(`  ${step.id} -->|"${diagramLabel(branch.label)}"| ${branch.goto}`);
    }
  }
  return ["```mermaid", ...lines, "```"].join("\n");
}

function flowDoc(doc: AutomationBlueprint): string {
  const steps = doc.steps ?? [];
  const byId = new Map<string, Step>(steps.map((step) => [step.id, step]));
  const stepRef = (id: string): string => {
    const found = byId.get(id);
    return found === undefined ? code(id) : `${line(found.name, 80)} (${code(id)})`;
  };

  const triggers = table(
    ["Trigger", "Type", "App", "Starts at", "Description"],
    (doc.triggers ?? []).map((trigger) => [
      cell(trigger.name, 80),
      code(trigger.type),
      cell(trigger.app, 80),
      cell(byId.get(trigger.starts_at)?.name ?? trigger.starts_at, 80),
      cell(trigger.description),
    ]),
  );

  const details = steps.map((step, index) => {
    const inputs = (step.inputs ?? []).map((entry) => [code(entry.key, 60), cell(entry.value, 300)]);
    const branches = (step.branches ?? []).map(
      (branch) => `${line(branch.label, 80)} → ${stepRef(branch.goto)}${branch.condition ? ` (${line(branch.condition, 200)})` : ""}`,
    );
    return page(
      heading(3, `${index + 1}. ${step.name}`),
      `**Type:** ${code(step.type)}${step.app ? ` · **App:** ${line(step.app, 80)}` : ""}${step.operation ? ` · **Operation:** ${line(step.operation, 120)}` : ""}`,
      line(step.description),
      inputs.length > 0 ? table(["Input", "Value"], inputs) : "",
      step.next ? `**Next:** ${stepRef(step.next)}` : "**Next:** the flow ends here",
      branches.length > 0 ? `**Branches:**\n\n${bullets(branches)}` : "",
    ).trimEnd();
  });

  const unreachable = findUnreachableSteps(doc);
  const warning =
    unreachable.length === 0
      ? ""
      : `> **Heads up:** these steps cannot be reached from any trigger: ${unreachable.map((id) => stepRef(id)).join(", ")}.`;

  return page(
    heading(1, "Automation flow"),
    field("Goal", doc.brief?.goal),
    field("Expected volume", doc.brief?.expected_volume),
    heading(2, "Diagram"),
    diagram(doc),
    warning,
    heading(2, "Triggers"),
    triggers,
    heading(2, "Steps"),
    details.length > 0 ? details.join("\n\n") : "_No steps yet._",
  );
}

function integrationsDoc(doc: AutomationBlueprint): string {
  const byId = new Map<string, Step>((doc.steps ?? []).map((step) => [step.id, step]));
  const stepName = (id: string): string => (id === "all" ? "All steps" : cell(byId.get(id)?.name ?? id, 80));

  return page(
    heading(1, "Integrations and error handling"),
    heading(2, "Connected apps"),
    table(
      ["App", "Sign-in method", "Purpose"],
      (doc.integrations ?? []).map((item) => [cell(item.app, 80), code(item.auth), cell(item.purpose)]),
    ),
    heading(2, "Error handling"),
    table(
      ["Applies to", "Strategy", "Retries", "Notify", "Fallback step"],
      (doc.error_policies ?? []).map((policy) => [
        stepName(policy.applies_to),
        code(policy.strategy),
        String(policy.max_retries ?? 0),
        cell(policy.notify, 80),
        policy.fallback_step ? stepName(policy.fallback_step) : "—",
      ]),
    ),
  );
}

/** MY API KEY -> MY_API_KEY. Always a valid environment variable name. */
function envName(name: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const safe = base === "" ? "VARIABLE" : base;
  return /^[0-9]/.test(safe) ? `VAR_${safe}` : safe;
}

function envExample(doc: AutomationBlueprint): string {
  const variables = doc.variables ?? [];
  if (variables.length === 0) return "";

  const used = new Map<string, number>();
  const blocks = variables.map((variable) => {
    const base = envName(variable.name);
    const count = (used.get(base) ?? 0) + 1;
    used.set(base, count);
    const name = count === 1 ? base : `${base}_${count}`;
    const note = plain(variable.description, 120);
    return [
      `# ${variable.kind === "secret" ? "SECRET" : "Setting"}: ${plain(variable.name, 60)}${note === "" ? "" : ` - ${note}`}`,
      `${name}=`,
    ].join("\n");
  });

  return [
    "# Copy this file to .env and fill in real values. Never commit .env.",
    "# Step inputs refer to these as {{variable name}} in blueprint.json.",
    "",
    blocks.join("\n\n"),
    "",
  ].join("\n");
}

export function automationDocs(doc: AutomationBlueprint): ExportFile[] {
  const files: ExportFile[] = [
    { path: "docs/flow.md", content: flowDoc(doc) },
    { path: "docs/integrations.md", content: integrationsDoc(doc) },
  ];
  const env = envExample(doc);
  if (env !== "") {
    files.push({ path: ".env.example", content: env });
  }
  return files;
}
