/**
 * The runtime files of a generated agent project (phase 15): the types, the tool loop, the chat API route
 * and the chat page. Synkrave writes them itself and the model never does, because this is the part that
 * must be exactly right: it holds the cost limits, the input limits and the rule that tool results are
 * data. The text never changes from one agent to the next (the spec only reaches the project through
 * lib/agent-config.ts), so it is the same for everyone and can be tested once.
 *
 * Written with String.raw so a backslash stays a backslash, and without backticks or dollar braces so
 * nothing in here is read as a template. The generated code calls the model with plain fetch, so the
 * project has no dependency on a model SDK version. Nothing here was run through npm or Next (this
 * environment cannot): the pure tests parse every file with the TypeScript compiler.
 */

export const AGENT_TYPES_FILE = String.raw`// Shared types of the agent.

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

/** The input of a tool. Every input is text: a tool turns it into a number or a date itself. */
export interface ToolInputSchema {
  type: "object";
  properties: Record<string, { type: "string"; description: string }>;
  required: string[];
}

export interface AgentTool {
  /** The name the model sees. */
  name: string;
  /** What the tool does, in plain words. The model reads this to decide when to use it. */
  description: string;
  inputSchema: ToolInputSchema;
  /** Runs the tool. Return a short plain text result. */
  run: (input: Record<string, unknown>) => Promise<string> | string;
}
`;

export const AGENT_LOOP_FILE = String.raw`import { buildSystemPrompt } from "@/lib/agent-config";
import { tools } from "@/lib/tools";
import type { ChatTurn } from "@/lib/agent-types";

/**
 * The agent loop: send the chat to the model, run the tools it asks for, send the results back, repeat
 * until it answers. It calls the Anthropic Messages API with plain fetch, using YOUR key from the
 * environment (ANTHROPIC_API_KEY). Every limit below protects your credit. Lower them if you like.
 */

const API_URL = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2023-06-01";
const DEFAULT_MODEL = "claude-sonnet-5-6";

export const LIMITS = {
  /** Messages accepted in one request. */
  maxTurns: 20,
  /** Characters accepted in one message. */
  maxMessageChars: 4000,
  /** How many times the model may ask for tools before it must answer. */
  maxToolRounds: 5,
  /** Tools run in one round. The rest get an error result. */
  maxToolsPerRound: 4,
  maxTeamCalls: 3,
  /** Output tokens of one model call. */
  maxOutputTokens: 1024,
  /** Characters of one tool result that reach the model. */
  maxToolResultChars: 4000,
  timeoutMs: 45000,
} as const;

export class AgentError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface TextPart {
  type: "text";
  text: string;
}

interface ToolUse {
  type: "tool_use";
  id: string;
  name: string;
  input: Record<string, unknown>;
}

interface ToolResult {
  type: "tool_result";
  tool_use_id: string;
  content: string;
  is_error: boolean;
}

interface ApiMessage {
  role: "user" | "assistant";
  content: string | Array<TextPart | ToolUse | ToolResult>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readBlocks(data: unknown): { texts: TextPart[]; uses: ToolUse[] } {
  const texts: TextPart[] = [];
  const uses: ToolUse[] = [];
  const content = isRecord(data) && Array.isArray(data.content) ? data.content : [];
  for (const block of content) {
    if (!isRecord(block)) continue;
    if (block.type === "text" && typeof block.text === "string" && block.text.trim() !== "") {
      texts.push({ type: "text", text: block.text });
    }
    if (block.type === "tool_use" && typeof block.id === "string" && typeof block.name === "string") {
      uses.push({ type: "tool_use", id: block.id, name: block.name, input: isRecord(block.input) ? block.input : {} });
    }
  }
  return { texts, uses };
}

async function callModel(apiKey: string, model: string, messages: ApiMessage[]): Promise<unknown> {
  const body: Record<string, unknown> = {
    model,
    max_tokens: LIMITS.maxOutputTokens,
    system: buildSystemPrompt(tools.map((tool) => tool.name)),
    messages,
  };
  if (tools.length > 0) {
    body.tools = tools.map((tool) => ({ name: tool.name, description: tool.description, input_schema: tool.inputSchema }));
  }
  let response: Response;
  try {
    response = await fetch(API_URL, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": API_VERSION },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(LIMITS.timeoutMs),
    });
  } catch {
    throw new AgentError(504, "The AI service did not answer in time. Please try again.");
  }
  if (!response.ok) {
    // The status goes to your server log only. Visitors get a plain message.
    console.error("Model call failed with status " + response.status);
    throw new AgentError(502, "The AI service returned an error. Please try again later.");
  }
  return response.json();
}

async function runTool(use: ToolUse): Promise<ToolResult> {
  const tool = tools.find((candidate) => candidate.name === use.name);
  if (tool === undefined) {
    return { type: "tool_result", tool_use_id: use.id, content: "Unknown tool.", is_error: true };
  }
  try {
    const output = await tool.run(use.input);
    return { type: "tool_result", tool_use_id: use.id, content: String(output).slice(0, LIMITS.maxToolResultChars), is_error: false };
  } catch {
    return { type: "tool_result", tool_use_id: use.id, content: "The tool failed.", is_error: true };
  }
}

export async function runAgent(history: ChatTurn[]): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (apiKey === undefined || apiKey.trim() === "") {
    throw new AgentError(500, "This agent is not set up yet: ANTHROPIC_API_KEY is missing.");
  }
  const model = process.env.AGENT_MODEL?.trim() || DEFAULT_MODEL;
  const messages: ApiMessage[] = history.map((turn) => ({ role: turn.role, content: turn.content }));

  let teamCalls = 0;
  for (let round = 0; round <= LIMITS.maxToolRounds; round += 1) {
    const data = await callModel(apiKey, model, messages);
    const { texts, uses } = readBlocks(data);
    if (uses.length === 0) {
      const reply = texts.map((part) => part.text).join("\n").trim();
      return reply === "" ? "Sorry, I have no answer for that." : reply;
    }
    if (round === LIMITS.maxToolRounds) break;

    messages.push({ role: "assistant", content: [...texts, ...uses] });
    const results: ToolResult[] = [];
    for (const [index, use] of uses.entries()) {
      if (use.name === "ask_teammate" && ++teamCalls > LIMITS.maxTeamCalls) {
        results.push({ type: "tool_result", tool_use_id: use.id, content: "The team limit for this message is reached.", is_error: true });
      } else if (index < LIMITS.maxToolsPerRound) {
        results.push(await runTool(use));
      } else {
        results.push({ type: "tool_result", tool_use_id: use.id, content: "Too many tool calls at once.", is_error: true });
      }
    }
    messages.push({ role: "user", content: results });
  }
  return "I could not finish that. Please try a shorter or simpler request.";
}
`;
