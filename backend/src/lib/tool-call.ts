import type Anthropic from "@anthropic-ai/sdk";

/**
 * Newer Claude models reject a forced tool_choice ("tool" or "any") with a 400. Callers still say which
 * tool they want; this turns that into what the model accepts.
 *
 *   Haiku 5.5   accepts a forced call, so the request is sent unchanged.
 *   all others  tool_choice "auto", low effort (thinking counts toward max_tokens), and an instruction
 *               to answer through the tool. If the model still answers in text, it is asked once more,
 *               but only when the first answer was quick, so the function time limit is not passed.
 *               Both calls' tokens are added up, so the books stay honest.
 */
const FORCED_TOOL_MODELS: ReadonlySet<string> = new Set(["claude-haiku-5-5"]);
const RETRY_ONLY_WITHIN_MS = 45_000;

export async function callForTool(
  params: Anthropic.MessageCreateParamsNonStreaming,
  send: (params: Anthropic.MessageCreateParamsNonStreaming) => Promise<Anthropic.Message>,
): Promise<Anthropic.Message> {
  const choice = params.tool_choice;
  if (choice === undefined || choice.type !== "tool" || FORCED_TOOL_MODELS.has(params.model)) return send(params);

  const toolName = choice.name;
  const instruction = `Answer by calling the ${toolName} tool exactly once. Do not answer in plain text.`;
  const system: Anthropic.TextBlockParam[] =
    typeof params.system === "string" ? [{ type: "text", text: params.system }] : [...(params.system ?? [])];
  system.push({ type: "text", text: instruction });
  const next: Anthropic.MessageCreateParamsNonStreaming = {
    ...params,
    system,
    tool_choice: { type: "auto", disable_parallel_tool_use: true },
    output_config: { effort: "low" },
  };

  const startedAt = Date.now();
  const first = await send(next);
  const called = first.content.some((block) => block.type === "tool_use" && block.name === toolName);
  if (called || first.stop_reason !== "end_turn" || Date.now() - startedAt > RETRY_ONLY_WITHIN_MS) return first;

  let second: Anthropic.Message;
  try {
    second = await send(next);
  } catch (error) {
    console.error("[tool-call] retry failed", error);
    return first; // the caller reports "no output" and still records the tokens of the first call
  }
  return {
    ...second,
    usage: {
      ...second.usage,
      input_tokens: first.usage.input_tokens + second.usage.input_tokens,
      output_tokens: first.usage.output_tokens + second.usage.output_tokens,
      cache_creation_input_tokens:
        (first.usage.cache_creation_input_tokens ?? 0) + (second.usage.cache_creation_input_tokens ?? 0),
      cache_read_input_tokens: (first.usage.cache_read_input_tokens ?? 0) + (second.usage.cache_read_input_tokens ?? 0),
    },
  };
}
