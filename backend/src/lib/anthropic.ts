import Anthropic from "@anthropic-ai/sdk";
import { getEnv } from "../config/env";
import { BLUEPRINT_SCHEMA_VERSION, blueprintSchema, type Blueprint } from "../db";
import { HttpError } from "./http";
import { BLUEPRINT_SYSTEM_PROMPT, BLUEPRINT_TOOL, BLUEPRINT_TOOL_NAME } from "./blueprintPrompt";

const MAX_OUTPUT_TOKENS = 8000;

let client: Anthropic | undefined;

function getClient(): Anthropic {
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
  client = new Anthropic({ apiKey });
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
    response = await anthropic.messages.create({
      model: apiModelId,
      max_tokens: MAX_OUTPUT_TOKENS,
      system: BLUEPRINT_SYSTEM_PROMPT,
      messages: [{ role: "user", content: prompt }],
      tools: [BLUEPRINT_TOOL],
      tool_choice: { type: "tool", name: BLUEPRINT_TOOL_NAME },
    });
  } catch (error) {
    // The real cause (rate limit, invalid key, model overloaded, etc.) is logged here because
    // HttpError responses are not logged by the global error handler — only unexpected errors
    // are. Losing this line would mean nobody can ever see why generation is failing.
    console.error("[anthropic] request failed", error);
    throw new HttpError(502, "generation_upstream_error", "The AI engine couldn't be reached. Try again in a moment.");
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
