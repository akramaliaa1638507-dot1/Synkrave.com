import { callForTool } from "../lib/tool-call";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod/v4";
import { getClient } from "../lib/anthropic";
import { attachUpstreamDetail } from "../lib/failure-detail";
import { HttpError } from "../lib/http";
import type { UsageTotals } from "./job-cost";
import { GROUP_CALL_TIMEOUT_MS } from "./limits";
import type { GeneratedFile } from "./validate-files";

/**
 * One paid model call that writes a group of files (phase 10). Shared by every generator.
 *
 * Rules that protect money:
 *   - maxRetries 0 on this call: the SDK never repeats a paid call by itself
 *   - streaming, so a long answer does not hit an idle HTTP timeout; the call gets GROUP_CALL_TIMEOUT_MS
 *   - the answer is forced through one tool (emit_files), so it is structured, never prose with code in it
 *   - the fixed rules and the build spec are sent as cached system blocks (prompt caching), because
 *     every group of one job repeats them. Cache use is recorded in the usage numbers.
 * A failed call throws GroupCallError, which carries the tokens already used, so the job still pays for them in its books.
 *
 * Never run in tests (the provider is mocked). First real run: phase 8's measurement and the first Mode A build.
 */

export const EMIT_FILES_TOOL_NAME = "emit_files";

export class GroupCallError extends HttpError {
  readonly usage: UsageTotals;

  constructor(status: number, code: string, message: string, usage?: UsageTotals) {
    super(status, code, message);
    this.name = "GroupCallError";
    this.usage = usage ?? { inputTokens: 0, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0 };
  }
}

export interface GroupCallInput {
  apiModelId: string;
  systemPrompt: string;
  specJson: string;
  userContent: string;
  maxTokens: number;
  maxFiles: number;
}

export interface GroupCallResult {
  files: GeneratedFile[];
  usage: UsageTotals;
}

export function buildEmitFilesTool(maxFiles: number): Anthropic.Tool {
  return {
    name: EMIT_FILES_TOOL_NAME,
    description: "Return the complete content of every requested file. Every file must be complete, never shortened.",
    input_schema: {
      type: "object",
      properties: {
        files: {
          type: "array",
          maxItems: maxFiles,
          items: {
            type: "object",
            properties: {
              path: { type: "string", description: "Relative path with forward slashes, exactly as requested" },
              content: { type: "string", description: "The complete file content" },
            },
            required: ["path", "content"],
            additionalProperties: false,
          },
        },
      },
      required: ["files"],
      additionalProperties: false,
    },
  };
}

const answerSchema = z.object({
  files: z.array(z.object({ path: z.string(), content: z.string() })),
});

function usageOf(message: Anthropic.Message): UsageTotals {
  return {
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
    cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
    cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
  };
}

export async function callGroup(input: GroupCallInput): Promise<GroupCallResult> {
  const anthropic = getClient();
  const tool = buildEmitFilesTool(input.maxFiles);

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
        tools: [tool],
        tool_choice: { type: "tool", name: EMIT_FILES_TOOL_NAME },
      },
      (params) => anthropic.messages.stream(params, { timeout: GROUP_CALL_TIMEOUT_MS, maxRetries: 0 }).finalMessage(),
    );
  } catch (error) {
    console.error("[build] model call failed", error);
    throw attachUpstreamDetail(
      new GroupCallError(502, "build_upstream_error", "The AI engine couldn't be reached. Try again in a moment."),
      error,
    );
  }

  const usage = usageOf(message);
  if (message.stop_reason === "max_tokens") {
    console.error("[build] output hit max_tokens", { outputTokens: usage.outputTokens });
    throw new GroupCallError(502, "group_too_large", "One part of the build was too large for a single step.", usage);
  }
  const toolUse = message.content.find(
    (block): block is Extract<(typeof message.content)[number], { type: "tool_use" }> =>
      block.type === "tool_use" && block.name === EMIT_FILES_TOOL_NAME,
  );
  if (toolUse === undefined) {
    throw new GroupCallError(502, "group_no_output", "The AI engine didn't return any files.", usage);
  }
  const parsed = answerSchema.safeParse(toolUse.input);
  if (!parsed.success) {
    throw new GroupCallError(502, "group_invalid_output", "The AI engine returned files in an unexpected shape.", usage);
  }
  return { files: parsed.data.files, usage };
}
