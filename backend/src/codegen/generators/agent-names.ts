import type { StoredBuildSpec } from "../spec-schema";

/**
 * Names for the agent generator (phase 15). Pure and deterministic: the same spec always gives the same
 * tool names and input keys, so the files Synkrave writes itself and the file the model writes can rely
 * on each other.
 */

export interface AgentToolPlan {
  /** Spec id, for example "tool_lookup_order". */
  id: string;
  /** Name the live model sees. Unique inside the agent. */
  name: string;
  description: string;
  /** Input keys (snake_case, unique inside the tool), each a string. */
  inputKeys: string[];
}

function wordsOf(text: string): string[] {
  return text.split(/[^A-Za-z0-9]+/).filter((w) => w !== "");
}

/** "Customer email" becomes "customer_email". Never empty, never starts with a digit. */
export function snakeOf(text: string, fallback: string): string {
  const joined = wordsOf(text)
    .map((w) => w.toLowerCase())
    .join("_")
    .slice(0, 40)
    .replace(/_+$/g, "");
  if (joined === "") return fallback;
  return /^[0-9]/.test(joined) ? `${fallback}_${joined}`.slice(0, 40) : joined;
}

function uniqueName(base: string, used: Set<string>): string {
  let candidate = base;
  let n = 2;
  while (used.has(candidate)) {
    candidate = `${base}_${n}`;
    n += 1;
  }
  used.add(candidate);
  return candidate;
}

/** The tools of the agent, with safe unique names. Empty for a spec that is not an agent or has no tools. */
export function agentToolsOf(spec: StoredBuildSpec): AgentToolPlan[] {
  if (!("agent" in spec)) return [];
  const usedNames = new Set<string>();
  return spec.agent.tools.map((tool, index) => {
    const name = uniqueName(snakeOf(tool.name, `tool_${index + 1}`), usedNames);
    const usedKeys = new Set<string>();
    const inputKeys = tool.inputs.map((input, i) => uniqueName(snakeOf(input, `input_${i + 1}`), usedKeys));
    return { id: tool.id, name, description: tool.description, inputKeys };
  });
}

/** Words that suggest a tool changes something outside the chat. Their sample version must say it is a demo. */
const EFFECT_WORDS =
  /\b(?:send|sends|email|mail|book|books|schedule|pay|charge|refund|post|publish|delete|remove|cancel|create|save|submit|update|notify)\b/i;

export function toolHasOutsideEffect(tool: Pick<AgentToolPlan, "name" | "description">): boolean {
  return EFFECT_WORDS.test(tool.name.replace(/_/g, " ")) || EFFECT_WORDS.test(tool.description);
}

export function agentRoleOf(spec: StoredBuildSpec): string {
  return "agent" in spec ? spec.agent.role : "";
}

export function agentWorkersOf(spec: StoredBuildSpec): Array<{ name: string; job: string }> {
  return "agent" in spec ? [...(spec.agent.workers ?? [])] : [];
}

export function agentGuardrailsOf(spec: StoredBuildSpec): string[] {
  return "agent" in spec ? [...spec.agent.guardrails] : [];
}
