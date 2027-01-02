import { callForTool } from "./tool-call";
import Anthropic from "@anthropic-ai/sdk";
import { getEnv } from "../config/env";
import {
  BLUEPRINT_SCHEMA_VERSION,
  blueprintSchema,
  validateKindBlueprint,
  type Blueprint,
  type BlueprintKind,
  type KindBlueprint,
} from "../db";
import { attachUpstreamDetail } from "./failure-detail";
import { HttpError } from "./http";
import { BLUEPRINT_SYSTEM_PROMPT, BLUEPRINT_TOOL, BLUEPRINT_TOOL_NAME } from "./blueprintPrompt";
import { getKindGeneration, withServerFields } from "./kind-tools";

const MAX_OUTPUT_TOKENS = 8000;
/**
 * v2 blueprints carry ids, cross-references and more collections than v1, so they run longer.
 * A guess, not a measurement: if runs report generation_too_large, raise it or trim the schema.
 */
const KIND_MAX_OUTPUT_TOKENS = 12000;

/**
 * BLUEPRINT_TOOL is declared `as const`, so its `required` list is a readonly tuple. Newer SDK
 * versions type `required` as a mutable string[] and reject the readonly one. This copies just
 * that list, so every other field of the tool is still checked against the SDK's Tool type.
 */
const BLUEPRINT_TOOL_PARAM: Anthropic.Tool = {
  ...BLUEPRINT_TOOL,
  input_schema: {
    ...BLUEPRINT_TOOL.input_schema,
    required: [...BLUEPRINT_TOOL.input_schema.required],
  },
};

let client: Anthropic | undefined;

/**
 * The shared Anthropic client. Exported so other server modules (generation here, chat edits in
 * lib/blueprint-edit.ts) reuse one client instead of each creating their own.
 */
export function getClient(): Anthropic {
  if (client !== undefined) {
    return client;
  }
  const apiKey = getEnv().ANTHROPIC_API_KEY;
  if (apiKey === undefined) {
    throw new HttpError(
      500,
      "generation_not_configured",
      "This build has no ANTHROPIC_API_KEY. Add it in Vercel (backend project) and redeploy.",
    );
  }
  // The default timeout is 10 minutes and the default is 2 retries. This function may run for at
  // most 300 seconds (vercel.json maxDuration), so a hung request would outlive it and never
  // reach the code that fails the run and refunds the credits. 100 seconds per attempt and one
  // retry keeps the worst case under the limit. Phase 4 (Inngest steps) replaces this budget.
  client = new Anthropic({ apiKey, timeout: 100_000, maxRetries: 1 });
  return client;
}

export interface GeneratedBlueprint {
  blueprint: Blueprint;
  inputTokens: number;
  outputTokens: number;
}

/**
 * Calls the model, forces it to answer through the emit_blueprint tool, and validates the
 * result against the same zod schema the database CHECK constraints assume. Throws HttpError
 * for every failure mode so the caller can always turn it into a clean generation_history row
 * plus a clean HTTP response, instead of a raw stack trace reaching the client.
 */
export async function generateBlueprint(apiModelId: string, prompt: string): Promise<GeneratedBlueprint> {
  const anthropic = getClient();

  let response: Anthropic.Message;
  try {
    response = await callForTool(
      {
        model: apiModelId,
        max_tokens: MAX_OUTPUT_TOKENS,
        system: BLUEPRINT_SYSTEM_PROMPT,
        messages: [{ role: "user", content: prompt }],
        tools: [BLUEPRINT_TOOL_PARAM],
        tool_choice: { type: "tool", name: BLUEPRINT_TOOL_NAME },
      },
      (params) => anthropic.messages.create(params),
    );
  } catch (error) {
    // The real cause (rate limit, invalid key, model overloaded, etc.) is logged here because
    // HttpError responses are not logged by the global error handler — only unexpected errors
    // are. Losing this line would mean nobody can ever see why generation is failing.
    console.error("[anthropic] request failed", error);
    throw attachUpstreamDetail(
      new HttpError(502, "generation_upstream_error", "The AI engine couldn't be reached. Try again in a moment."),
      error,
    );
  }

  const toolUse = response.content.find(
    (block): block is Extract<(typeof response.content)[number], { type: "tool_use" }> =>
      block.type === "tool_use" && block.name === BLUEPRINT_TOOL_NAME,
  );

  if (toolUse === undefined) {
    console.error("[anthropic] no tool_use block in response", { stopReason: response.stop_reason });
    throw new HttpError(502, "generation_no_output", "The AI engine didn't return a blueprint. Try again.");
  }

  // schema_version is ours to set, not the model's — never trust a client- or model-supplied
  // version number for something a database CHECK constraint keys off of.
  const candidate = { ...(toolUse.input as Record<string, unknown>), schema_version: BLUEPRINT_SCHEMA_VERSION };
  const parsed = blueprintSchema.safeParse(candidate);
  if (!parsed.success) {
    console.error("[anthropic] tool output failed validation", parsed.error.issues.slice(0, 10));
    throw new HttpError(502, "generation_invalid_output", "The AI engine returned an unexpected blueprint shape. Try again.");
  }

  return {
    blueprint: parsed.data,
    inputTokens: response.usage.input_tokens,
    outputTokens: response.usage.output_tokens,
  };
}

export interface GeneratedKindBlueprint {
  kind: BlueprintKind;
  blueprint: KindBlueprint;
  inputTokens: number;
  outputTokens: number;
}

/**
 * The v2 path. Same contract as generateBlueprint (HttpError for every failure, so the caller can
 * always write a clean generation_history row), but the tool, system prompt and validation all
 * come from the requested kind. The model never sets kind, schema_version or revision. The
 * server adds them (withServerFields) before validating, then validateKindBlueprint runs the
 * same cross-reference checks the patch layer relies on.
 */
export async function generateKindBlueprint(apiModelId: string, prompt: string, kind: BlueprintKind): Promise<GeneratedKindBlueprint> {
  const anthropic = getClient();

  let generation: ReturnType<typeof getKindGeneration>;
  try {
    generation = getKindGeneration(kind);
  } catch (error) {
    console.error(`[anthropic] kind "${kind}" is not ready`, error);
    throw new HttpError(500, "generation_not_ready", "This blueprint type is temporarily unavailable. Try again later.");
  }

  let response: Anthropic.Message;
  try {
    response = await callForTool(
      {
        model: apiModelId,
        max_tokens: KIND_MAX_OUTPUT_TOKENS,
        system: generation.systemPrompt,
        messages: [{ role: "user", content: prompt }],
        tools: [generation.tool],
        tool_choice: { type: "tool", name: generation.toolName },
      },
      (params) => anthropic.messages.create(params),
    );
  } catch (error) {
    console.error("[anthropic] request failed", error);
    throw attachUpstreamDetail(
      new HttpError(502, "generation_upstream_error", "The AI engine couldn't be reached. Try again in a moment."),
      error,
    );
  }

  // A cut-off tool call is truncated JSON. Say so, instead of reporting a confusing shape error.
  if (response.stop_reason === "max_tokens") {
    console.error("[anthropic] kind output hit max_tokens", { kind, outputTokens: response.usage.output_tokens });
    throw new HttpError(502, "generation_too_large", "That blueprint came out too large. Try a shorter, more focused description.");
  }

  const toolUse = response.content.find(
    (block): block is Extract<(typeof response.content)[number], { type: "tool_use" }> =>
      block.type === "tool_use" && block.name === generation.toolName,
  );
  if (toolUse === undefined) {
    console.error("[anthropic] no tool_use block in response", { kind, stopReason: response.stop_reason });
    throw new HttpError(502, "generation_no_output", "The AI engine didn't return a blueprint. Try again.");
  }

  const parsed = validateKindBlueprint(withServerFields(kind, toolUse.input));
  // `data` is typed KindBlueprint | null. It is only null on failure, but the type does not say
  // so, so the null check is spelled out here instead of relying on `success` alone.
  if (!parsed.success || parsed.data === null) {
    console.error("[anthropic] kind output failed validation", { kind, issues: parsed.issues.slice(0, 10) });
    throw new HttpError(502, "generation_invalid_output", "The AI engine returned an unexpected blueprint shape. Try again.");
  }

  return {
    kind,
    blueprint: parsed.data,
    inputTokens: response.usage.input_tokens,
    outputTokens: response.usage.output_tokens,
  };
}
