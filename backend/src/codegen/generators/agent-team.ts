/**
 * Phase 51: a small team. The chief is the normal agent; it can ask up to 3 teammates. Teammates only think and
 * write (no tools), so they cannot send anything. The loop allows at most 3 asks per message.
 */
export interface TeamWorker {
  name: string;
  job: string;
}

export function teamFile(workers: readonly TeamWorker[], toolsFrom: string): string {
  return `// Made by Synkrave. Edit the names and jobs below to change your team.
import { tools as baseTools } from "${toolsFrom}";
import type { AgentTool } from "@/lib/agent-types";

const WORKERS: ReadonlyArray<{ name: string; job: string }> = ${JSON.stringify(workers, null, 2)};

const askTeammate: AgentTool = {
  name: "ask_teammate",
  description: "Ask one teammate for help. Teammates: " + WORKERS.map((w) => w.name + " (" + w.job + ")").join("; "),
  inputSchema: {
    type: "object",
    properties: {
      name: { type: "string", description: "The teammate's name" },
      task: { type: "string", description: "What you want from them, with everything they need to know" },
    },
    required: ["name", "task"],
  },
  run: async (input) => {
    const worker = WORKERS.find((w) => w.name === input.name);
    if (worker === undefined) return "No teammate has that name.";
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY ?? "",
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: process.env.AGENT_MODEL?.trim() || "claude-sonnet-5-6",
        max_tokens: 800,
        system: "You are " + worker.name + ". Your job: " + worker.job + " You only write an answer for your team lead. You cannot send or change anything.",
        messages: [{ role: "user", content: String(input.task).slice(0, 4000) }],
      }),
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) return "The teammate could not answer.";
    const data = (await response.json()) as { content?: Array<{ type: string; text?: string }> };
    return (data.content ?? []).map((part) => (part.type === "text" ? (part.text ?? "") : "")).join("") || "No answer.";
  },
};

export const tools: AgentTool[] = [...baseTools, askTeammate];
`;
}
