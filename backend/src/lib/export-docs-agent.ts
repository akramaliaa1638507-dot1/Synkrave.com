import type { AgentBlueprint } from "../db/schema/agent-blueprint";
import type { ExportFile } from "./export-bundle";
import { bullets, cell, code, field, heading, line, page, table, yesNo } from "./export-markdown";

/**
 * Docs for an agent blueprint:
 *   docs/agent.md       who the agent is, its memory and the channels it runs on
 *   docs/tools.md       every tool with its side effects, and the knowledge sources
 *   docs/safety.md      guardrails, the tools that need approval, and handoffs to people
 *   docs/workflows.md   step-by-step workflows and the test scenarios
 *   system-prompt.txt   the system prompt exactly as written, ready to paste (only if one exists)
 */

type Tool = AgentBlueprint["tools"][number];

function agentDoc(doc: AgentBlueprint): string {
  const profile = doc.profile;
  const memory = doc.memory;
  return page(
    heading(1, "Agent"),
    field("Role", profile?.role, 120),
    field("Goal", profile?.goal),
    field("Tone", profile?.tone),
    heading(2, "Memory"),
    field("Short term", memory?.short_term, 20),
    field("Long term", memory?.long_term, 20),
    (memory?.remember ?? []).length > 0 ? `**Remembers:**\n\n${bullets((memory?.remember ?? []).map((item) => line(item, 120)))}` : "",
    heading(2, "Channels"),
    table(
      ["Channel", "Notes"],
      (doc.channels ?? []).map((item) => [code(item.type), cell(item.notes)]),
    ),
  );
}

function toolsDoc(doc: AgentBlueprint): string {
  const tools = doc.tools ?? [];
  const inputDetails = tools
    .filter((tool) => (tool.inputs ?? []).length > 0)
    .map((tool) =>
      page(
        heading(3, tool.name),
        table(
          ["Input", "Type", "Required", "Description"],
          tool.inputs.map((entry) => [code(entry.name, 60), code(entry.type, 40), yesNo(entry.required), cell(entry.description)]),
        ),
      ).trimEnd(),
    );

  return page(
    heading(1, "Tools and knowledge"),
    heading(2, "Tools"),
    table(
      ["Tool", "Kind", "Side effect", "Needs approval", "When to use it"],
      tools.map((tool) => [
        cell(tool.name, 80),
        code(tool.kind),
        code(tool.side_effect),
        yesNo(tool.needs_approval),
        cell(tool.description),
      ]),
    ),
    inputDetails.length > 0 ? heading(2, "Tool inputs") : "",
    ...inputDetails,
    heading(2, "Knowledge sources"),
    table(
      ["Source", "Type", "Description"],
      (doc.knowledge ?? []).map((item) => [cell(item.name, 80), code(item.type), cell(item.description)]),
    ),
  );
}

function safetyDoc(doc: AgentBlueprint): string {
  const tools = doc.tools ?? [];
  const byId = new Map<string, Tool>(tools.map((tool) => [tool.id, tool]));
  const toolNames = (ids: string[]): string => {
    const names = (ids ?? []).map((id) => byId.get(id)?.name ?? id);
    return names.length === 0 ? "All tools" : cell(names.join(", "), 200);
  };

  const approval = tools.filter((tool) => tool.needs_approval).map((tool) => `${line(tool.name, 80)} (${code(tool.side_effect)})`);

  return page(
    heading(1, "Safety and handoffs"),
    heading(2, "Guardrails"),
    table(
      ["Type", "Severity", "Rule", "Applies to"],
      (doc.guardrails ?? []).map((rule) => [code(rule.type), code(rule.severity), cell(rule.rule, 500), toolNames(rule.tool_ids)]),
    ),
    heading(2, "Tools that need a person's approval"),
    bullets(approval),
    heading(2, "Handoffs"),
    table(
      ["Handoff", "When", "To", "Message"],
      (doc.handoffs ?? []).map((item) => [
        cell(item.name, 80),
        cell(item.condition, 300),
        `${code(item.target)}${item.target_name ? ` ${cell(item.target_name, 80)}` : ""}`,
        cell(item.message),
      ]),
    ),
  );
}

function workflowsDoc(doc: AgentBlueprint): string {
  const byId = new Map<string, Tool>((doc.tools ?? []).map((tool) => [tool.id, tool]));

  const workflows = (doc.workflows ?? []).map((flow) => {
    const steps = (flow.steps ?? []).map((step, index) => {
      const tool = step.tool_id ? byId.get(step.tool_id) : undefined;
      return `${index + 1}. ${line(step.instruction)}${tool === undefined ? "" : ` _(uses ${line(tool.name, 80)})_`}`;
    });
    return page(heading(3, flow.name), field("When", flow.when), steps.length > 0 ? steps.join("\n") : "_No steps yet._").trimEnd();
  });

  return page(
    heading(1, "Workflows and test scenarios"),
    heading(2, "Workflows"),
    workflows.length > 0 ? workflows.join("\n\n") : "_No workflows defined._",
    heading(2, "Test scenarios"),
    table(
      ["Scenario", "Expected behaviour"],
      (doc.eval_cases ?? []).map((item) => [cell(item.scenario, 500), cell(item.expected, 500)]),
    ),
  );
}

export function agentDocs(doc: AgentBlueprint): ExportFile[] {
  const files: ExportFile[] = [
    { path: "docs/agent.md", content: agentDoc(doc) },
    { path: "docs/tools.md", content: toolsDoc(doc) },
    { path: "docs/safety.md", content: safetyDoc(doc) },
    { path: "docs/workflows.md", content: workflowsDoc(doc) },
  ];
  const systemPrompt = typeof doc.profile?.system_prompt === "string" ? doc.profile.system_prompt.trim() : "";
  if (systemPrompt !== "") {
    files.push({ path: "system-prompt.txt", content: `${systemPrompt.replace(/\r\n?/g, "\n")}\n` });
  }
  return files;
}
