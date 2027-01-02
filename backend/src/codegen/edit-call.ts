import { callForTool } from "../lib/tool-call";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod/v4";
import { getClient } from "../lib/anthropic";
import { attachUpstreamDetail } from "../lib/failure-detail";
import { HttpError } from "../lib/http";
import { EDIT_CALL_TIMEOUT_MS, MAX_OPS_PER_EDIT } from "./edit-limits";
import { editOpsSchema, type EditOp } from "./edit-ops";
import type { UsageTotals } from "./job-cost";

/**
 * One paid model call that proposes file edits (phase 17). Same rules as group-call.ts: maxRetries 0, so
 * the SDK never repeats a paid call, streaming with a timeout, the answer forced through one tool, the
 * fixed rules and the build spec as cached system blocks. A failed call carries the tokens already used.
 *
 * Never run in tests (the provider is mocked). First real run: the first chat fix in a real build.
 */

export const EMIT_EDITS_TOOL_NAME = "emit_edits";

export class EditCallError extends HttpError {
  readonly usage: UsageTotals;

  constructor(status: number, code: string, message: string, usage?: UsageTotals) {
    super(status, code, message);
    this.name = "EditCallError";
    this.usage = usage ?? { inputTokens: 0, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0 };
  }
}

export interface EditCallInput {
  apiModelId: string;
  systemPrompt: string;
  specJson: string;
  userContent: string;
  maxTokens: number;
}

export interface EditCallResult {
  summary: string;
  note: string | undefined;
  ops: EditOp[];
  usage: UsageTotals;
}

function buildTool(): Anthropic.Tool {
  return {
    name: EMIT_EDITS_TOOL_NAME,
    description: "Return the changes to make, or no changes with a note when the request cannot be done or is unclear.",
    input_schema: {
      type: "object",
      properties: {
        summary: { type: "string", description: "One plain sentence about what changed" },
        note: { type: "string", description: "Optional: a question, a reason, or a file that would also need a look" },
        edits: {
          type: "array",
          maxItems: MAX_OPS_PER_EDIT,
          items: {
            type: "object",
            properties: {
              op: { type: "string", enum: ["replace", "create", "delete"] },
              path: { type: "string", description: "Relative path, exactly as in the file list" },
              find: { type: "string", description: "replace only: text copied exactly from the file, appearing exactly once" },
              replace: { type: "string", description: "replace only: the new text" },
              content: { type: "string", description: "create only: the complete content of the new file" },
            },
            required: ["op", "path"],
            additionalProperties: false,
          },
        },
      },
      required: ["summary", "edits"],
      additionalProperties: false,
    },
  };
}

const answerSchema = z.object({
  summary: z.string().max(400),
  note: z.string().max(600).optional(),
  edits: z.array(z.unknown()).max(MAX_OPS_PER_EDIT),
});

function usageOf(message: Anthropic.Message): UsageTotals {
  return {
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
    cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
    cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
  };
}

export async function callEdit(input: EditCallInput): Promise<EditCallResult> {
  const anthropic = getClient();
  let message: Anthropic.Message;
  try {
    message = await callForTool(
      {
        model: input.apiModelId,
        max_tokens: input.maxTokens,
        system: [
          { type: "text", text: input.systemPrompt, cache_control: { type: "ephemeral" } },
          { type: "text", text: `Build spec (JSON):\n${input.specJson}`, cache_control: { type: "ephemeral" } },
        ],
        messages: [{ role: "user", content: input.userContent }],
        tools: [buildTool()],
        tool_choice: { type: "tool", name: EMIT_EDITS_TOOL_NAME },
      },
      (params) => anthropic.messages.stream(params, { timeout: EDIT_CALL_TIMEOUT_MS, maxRetries: 0 }).finalMessage(),
    );
  } catch (error) {
    console.error("[build/edit] model call failed", error);
    throw attachUpstreamDetail(
      new EditCallError(502, "edit_upstream_error", "The AI engine couldn't be reached. Try again in a moment."),
      error,
    );
  }

  const usage = usageOf(message);
  if (message.stop_reason === "max_tokens") {
    throw new EditCallError(502, "edit_too_large", "That change is too large for one fix. Try asking for a smaller change.", usage);
  }
  const toolUse = message.content.find(
    (block): block is Extract<(typeof message.content)[number], { type: "tool_use" }> =>
      block.type === "tool_use" && block.name === EMIT_EDITS_TOOL_NAME,
  );
  if (toolUse === undefined) throw new EditCallError(502, "edit_no_output", "The AI engine didn't return any changes.", usage);
  const parsed = answerSchema.safeParse(toolUse.input);
  if (!parsed.success) throw new EditCallError(502, "edit_invalid_output", "The AI engine returned changes in an unexpected shape.", usage);

  const rawEdits = parsed.data.edits;
  if (rawEdits.length === 0) return { summary: parsed.data.summary, note: parsed.data.note, ops: [], usage };
  const ops = editOpsSchema.safeParse(rawEdits);
  if (!ops.success) throw new EditCallError(502, "edit_invalid_output", "The AI engine returned changes in an unexpected shape.", usage);
  return { summary: parsed.data.summary, note: parsed.data.note, ops: ops.data, usage };
}
