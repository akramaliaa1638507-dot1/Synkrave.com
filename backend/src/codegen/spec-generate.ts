import { callForTool } from "../lib/tool-call";
import type Anthropic from "@anthropic-ai/sdk";
import { attachUpstreamDetail } from "../lib/failure-detail";
import { getClient } from "../lib/anthropic";
import { HttpError } from "../lib/http";
import { getBuildSpecGeneration } from "./spec-tool";
import { validateBuildSpec, type BuildSpecKind, type StoredBuildSpec } from "./spec-schema";

/**
 * Asks the model for the short build spec (phase 9). Same contract as generateKindBlueprint in
 * lib/anthropic.ts: every failure is an HttpError, so the route can answer cleanly. The one
 * addition: a BuildSpecError carries the tokens the failed call already used, because a call that
 * returns a broken answer still costs money and the route records it.
 *
 * The cap below is a GUESS, not a measurement. A spec is limited to 12,000 characters, which is
 * roughly 3,000 to 4,000 tokens, so 6,000 leaves room. If runs report spec_too_large, phase 8's
 * measured numbers decide the new cap.
 */
export const SPEC_MAX_OUTPUT_TOKENS = 10_000;

export class BuildSpecError extends HttpError {
  readonly inputTokens: number;
  readonly outputTokens: number;

  constructor(status: number, code: string, message: string, usage?: { inputTokens: number; outputTokens: number }) {
    super(status, code, message);
    this.name = "BuildSpecError";
    this.inputTokens = usage?.inputTokens ?? 0;
    this.outputTokens = usage?.outputTokens ?? 0;
  }
}

export interface GeneratedBuildSpec {
  kind: BuildSpecKind;
  spec: StoredBuildSpec;
  inputTokens: number;
  outputTokens: number;
}

export async function generateBuildSpec(apiModelId: string, prompt: string, kind: BuildSpecKind): Promise<GeneratedBuildSpec> {
  const anthropic = getClient();

  let generation: ReturnType<typeof getBuildSpecGeneration>;
  try {
    generation = getBuildSpecGeneration(kind);
  } catch (error) {
    console.error(`[build-spec] kind "${kind}" is not ready`, error);
    throw new BuildSpecError(500, "spec_not_ready", "This build type is temporarily unavailable. Try again later.");
  }

  let response: Anthropic.Message;
  try {
    response = await callForTool(
      {
        model: apiModelId,
        max_tokens: SPEC_MAX_OUTPUT_TOKENS,
        system: generation.systemPrompt,
        messages: [{ role: "user", content: prompt }],
        tools: [generation.tool],
        tool_choice: { type: "tool", name: generation.toolName },
      },
      (params) => anthropic.messages.create(params),
    );
  } catch (error) {
    console.error("[build-spec] request failed", error);
    throw attachUpstreamDetail(
      new BuildSpecError(502, "spec_upstream_error", "The AI engine couldn't be reached. Try again in a moment."),
      error,
    );
  }

  const usage = { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens };

  if (response.stop_reason === "max_tokens") {
    console.error("[build-spec] output hit max_tokens", { kind, outputTokens: usage.outputTokens });
    throw new BuildSpecError(
      502,
      "spec_too_large",
      "That description made a spec that is too large. Try a shorter, more focused description.",
      usage,
    );
  }

  const toolUse = response.content.find(
    (block): block is Extract<(typeof response.content)[number], { type: "tool_use" }> =>
      block.type === "tool_use" && block.name === generation.toolName,
  );
  if (toolUse === undefined) {
    console.error("[build-spec] no tool_use block in response", { kind, stopReason: response.stop_reason });
    throw new BuildSpecError(502, "spec_no_output", "The AI engine didn't return a spec. Try again.", usage);
  }

  const validated = validateBuildSpec(kind, toolUse.input);
  if (!validated.success) {
    console.error("[build-spec] output failed validation", { kind, issues: validated.issues });
    throw new BuildSpecError(502, "spec_invalid_output", "The AI engine returned an unexpected spec. Try again.", usage);
  }

  return { kind, spec: validated.spec, ...usage };
}
