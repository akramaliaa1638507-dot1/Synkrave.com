import type { FilePlanGroup } from "../generator";
import type { StoredBuildSpec } from "../spec-schema";
import { agentToolsOf, toolHasOutsideEffect } from "./agent-names";
import { camelOf, fieldNames, pascalOf } from "./web-names";

/**
 * The ordered groups of files the model writes for an agent project (phase 15), one model call each:
 *   knowledge  lib/knowledge.ts, the sample rows (only when the spec has data types)
 *   tools      lib/tools.ts, one handler per tool (only when the spec has tools)
 * The tools group is always planned, even for an agent with no tools (the model then writes an empty list),
 * because the shared pipeline refuses an empty plan and lib/tools.ts must exist for the loop to import. The tool
 * names and input keys are decided in code (agent-names.ts) and written into the instructions, so the
 * checks can hold the model to them.
 */

function knowledgeInstructions(spec: StoredBuildSpec): string {
  const lines = spec.data_types.map((dataType) => {
    const names = fieldNames(dataType.fields.map((f) => f.name));
    const fields = dataType.fields.map((f, i) => `${names[i]} (${f.type}, from "${f.name}")`).join(", ");
    return `- export const ${camelOf(dataType.id)}Rows: ${pascalOf(dataType.id)}[] with exactly ${dataType.sample_rows} realistic rows. Each row has a unique string id like "${camelOf(dataType.id)}-1" and these fields: ${fields}. The "${dataType.name}" data type.`;
  });
  return [
    'Write lib/knowledge.ts: the sample knowledge of the agent. It is what the tools look things up in. Import the types from "@/lib/types" (do not redefine them). Export exactly these arrays:',
    ...lines,
    "Notes: a field of type image holds a short text label, never a URL. A field of type date holds an ISO date string. A field of type choice holds one of a few plausible values. Plain data only, no functions.",
  ].join("\n");
}

function toolsInstructions(spec: StoredBuildSpec): string {
  const tools = agentToolsOf(spec);
  const knowledge =
    spec.data_types.length > 0
      ? `Sample data is available from "@/lib/knowledge": ${spec.data_types.map((d) => `${camelOf(d.id)}Rows (${pascalOf(d.id)}[])`).join(", ")}. The row types are in "@/lib/types". Use it where it fits.`
      : "This agent has no sample data module. Tools calculate or return fixed honest text.";
  const blocks = tools.map((tool, index) => {
    const inputs =
      tool.inputKeys.length === 0
        ? "no inputs (use an empty properties object and an empty required list)"
        : `inputs (all strings, all required): ${tool.inputKeys.join(", ")}`;
    const demo = toolHasOutsideEffect(tool)
      ? 'This tool sounds like it acts outside the chat. In this version it is a DEMO: run does nothing real and returns a result that starts with "Demo only:" and says nothing was sent, booked or saved.'
      : "";
    return [`${index + 1}. name "${tool.name}"`, `   What it does: ${tool.description}`, `   ${inputs}`, demo === "" ? "" : `   ${demo}`]
      .filter((l) => l !== "")
      .join("\n");
  });
  return [
    tools.length === 0
      ? 'Write lib/tools.ts for an agent with no tools: import type { AgentTool } from "@/lib/agent-types"; and export const tools: AgentTool[] = []; and nothing else.'
      : "Write lib/tools.ts: export const tools: AgentTool[] with exactly these tools, in this order, each with exactly this name:",
    ...blocks,
    knowledge,
  ].join("\n");
}

export function agentPlan(spec: StoredBuildSpec): FilePlanGroup[] {
  const groups: FilePlanGroup[] = [];
  const hasData = spec.data_types.length > 0;
  if (hasData) {
    groups.push({
      key: "knowledge",
      title: "Sample knowledge",
      paths: ["lib/knowledge.ts"],
      contextPaths: ["lib/types.ts"],
      instructions: knowledgeInstructions(spec),
    });
  }
  groups.push({
    key: "tools",
    title: "Tools",
    paths: ["lib/tools.ts"],
    contextPaths: ["lib/agent-types.ts", ...(hasData ? ["lib/types.ts", "lib/knowledge.ts"] : [])],
    instructions: toolsInstructions(spec),
  });
  return groups;
}
