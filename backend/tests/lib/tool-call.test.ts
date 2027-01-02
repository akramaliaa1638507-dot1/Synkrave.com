import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { resolveBuildModel } from "../../src/codegen/models";
import { callForTool } from "../../src/lib/tool-call";

const params = (model: string): Anthropic.MessageCreateParamsNonStreaming => ({
  model,
  max_tokens: 100,
  system: "rules",
  messages: [{ role: "user", content: "hi" }],
  tools: [{ name: "emit", input_schema: { type: "object" } }],
  tool_choice: { type: "tool", name: "emit" },
});

const answer = (content: unknown[]): Anthropic.Message =>
  ({ content, stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 } }) as unknown as Anthropic.Message;

describe("callForTool", () => {
  it("keeps the forced call for Haiku", async () => {
    const send = vi.fn(async () => answer([]));
    await callForTool(params("claude-haiku-5-5"), send);
    expect(send).toHaveBeenCalledWith(params("claude-haiku-5-5"));
  });

  it("uses auto for other models, retries once and adds up the tokens", async () => {
    const send = vi
      .fn<(p: Anthropic.MessageCreateParamsNonStreaming) => Promise<Anthropic.Message>>()
      .mockResolvedValueOnce(answer([{ type: "text", text: "no" }]))
      .mockResolvedValueOnce(answer([{ type: "tool_use", name: "emit", input: {} }]));
    const result = await callForTool(params("claude-opus-5-6"), send);
    expect(send.mock.calls[0]?.[0].tool_choice).toMatchObject({ type: "auto" });
    expect(send).toHaveBeenCalledTimes(2);
    expect(result.usage).toMatchObject({ input_tokens: 20, output_tokens: 10 });
  });
});

describe("build model choice", () => {
  it("uses the person's model, unless the owner overrides it or the plan does not allow it", () => {
    const choice = { modelId: "claude-sonnet-5.6", tier: "starter" as const };
    expect(resolveBuildModel({}, choice)?.id).toBe("claude-sonnet-5.6");
    expect(resolveBuildModel({ MODE_A_MODEL_ID: "claude-haiku-5.5" }, choice)?.id).toBe("claude-haiku-5.5");
    expect(resolveBuildModel({}, { modelId: "claude-fable-5.2", tier: "starter" })?.id).toBe("claude-sonnet-5.6");
  });
});
