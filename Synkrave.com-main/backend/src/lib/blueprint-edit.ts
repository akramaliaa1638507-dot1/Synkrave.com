import type Anthropic from "@anthropic-ai/sdk";
import {
  applyBlueprintPatch,
  blueprintKindOf,
  validateKindBlueprint,
  type ApplyPatchFailure,
  type ApplyPatchResult,
  type BlueprintKind,
  type KindBlueprint,
} from "../db";
import { getClient } from "./anthropic";
import { sumUsage, type EditTokenUsage } from "./edit-pricing";
import { attachUpstreamDetail } from "./failure-detail";
import { HttpError } from "./http";
import {
  PATCH_MAX_OUTPUT_TOKENS,
  buildPatchUserMessage,
  getPatchGeneration,
  withPatchServerFields,
} from "./patch-tool";

/**
 * The chat-edit engine (Phase 3 Step 1). Pure orchestration: no database, no billing.
 *
 * Flow: validate the stored blueprint -> ask the model for a patch (forced tool call) ->
 * apply it with applyBlueprintPatch -> report whether anything actually changed.
 * If the patch is rejected, the model gets ONE chance to fix it, with the exact reason.
 *
 * The route (routes/projectEdit.ts) owns everything around this:
 *   - the 409 stale-revision check against the database,
 *   - saving the new blueprint and bumping the revision (only when `changed` is true),
 *   - charging credits (never for a no-op) and refunding on failure.
 *
 * Every failure is a BlueprintEditError that carries the tokens already spent, so the
 * route can log the real provider cost even when it refunds the customer.
 */

/** One first try plus one retry that shows the model why its patch was rejected. */
export const MAX_EDIT_ATTEMPTS = 2;
export const MAX_EDIT_INSTRUCTION_CHARS = 2000;

const MAX_FEEDBACK_CHARS = 1500;
const MAX_SUMMARY_CHARS = 200;
/** Rough size of the retry feedback message, used only for the worst-case estimate. */
const RETRY_FEEDBACK_TOKEN_ALLOWANCE = 500;
/** JSON is dense, so 3 characters per token is deliberately on the cautious side. */
const CHARS_PER_TOKEN_ESTIMATE = 3;

export class BlueprintEditError extends HttpError {
  /** Tokens already spent by the time this failure happened (zero if none). */
  readonly usage: EditTokenUsage;

  constructor(status: number, code: string, message: string, usage: EditTokenUsage) {
    super(status, code, message);
    this.name = "BlueprintEditError";
    this.usage = usage;
  }
}

const NO_USAGE: EditTokenUsage = { inputTokens: 0, outputTokens: 0 };

export interface EditableBlueprint {
  readonly kind: BlueprintKind;
  readonly data: KindBlueprint;
}

/**
 * Gate for chat edits. Call it BEFORE charging or calling the model.
 * - no blueprint yet -> 422 no_blueprint
 * - legacy V1 blueprint (no `kind`) -> 422 legacy_blueprint_not_editable
 * - a V2 blueprint that no longer validates -> 422 blueprint_invalid
 */
export function assertEditableBlueprint(blueprint: unknown): EditableBlueprint {
  if (blueprint === null || blueprint === undefined) {
    throw new HttpError(422, "no_blueprint", "This project doesn't have a blueprint to edit yet.");
  }
  if (blueprintKindOf(blueprint) === null) {
    throw new HttpError(
      422,
      "legacy_blueprint_not_editable",
      "This blueprint was made with an older version of Synkrave and can't be edited by chat. Generate a new blueprint to use chat edits.",
    );
  }

  const validated = validateKindBlueprint(blueprint);
  if (!validated.success || validated.kind === null || validated.data === null) {
    console.error("[blueprint-edit] stored blueprint failed validation", validated.issues.slice(0, 10));
    throw new HttpError(
      422,
      "blueprint_invalid",
      "This blueprint can't be edited because its saved data is no longer valid.",
    );
  }
  return { kind: validated.kind, data: validated.data };
}

/** Trims and bounds the person's request. Throws 400 invalid_instruction. */
export function normalizeInstruction(raw: unknown): string {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (text.length === 0) {
    throw new HttpError(400, "invalid_instruction", "Tell me what you'd like to change.");
  }
  if (text.length > MAX_EDIT_INSTRUCTION_CHARS) {
    throw new HttpError(
      400,
      "invalid_instruction",
      `That request is too long. Keep it under ${MAX_EDIT_INSTRUCTION_CHARS} characters.`,
    );
  }
  return text;
}

/**
 * Worst-case token usage for one edit (every attempt, output at the max_tokens cap), for the
 * balance check before the model is called. Real usage is always at or below this.
 */
export function estimateEditWorstCaseUsage(editable: EditableBlueprint, instruction: string): EditTokenUsage {
  const generation = getPatchGeneration(editable.kind);
  const requestChars =
    generation.systemPrompt.length +
    JSON.stringify(generation.tool).length +
    buildPatchUserMessage(editable.data, editable.data.revision, instruction).length;
  const firstInput = Math.ceil(requestChars / CHARS_PER_TOKEN_ESTIMATE);

  let inputTokens = 0;
  for (let attempt = 0; attempt < MAX_EDIT_ATTEMPTS; attempt += 1) {
    // Each retry resends the request plus the previous answer and the feedback message.
    inputTokens += firstInput + attempt * (PATCH_MAX_OUTPUT_TOKENS + RETRY_FEEDBACK_TOKEN_ALLOWANCE);
  }
  return { inputTokens, outputTokens: MAX_EDIT_ATTEMPTS * PATCH_MAX_OUTPUT_TOKENS };
}

export interface EditBlueprintInput {
  /** The exact model string for the Anthropic API (RunnableModel.apiModelId). */
  readonly apiModelId: string;
  /** The project's stored blueprint, exactly as read from the database. */
  readonly blueprint: unknown;
  /** The person's request. Run it through normalizeInstruction first. */
  readonly instruction: string;
}

export interface EditBlueprintOutcome {
  /** False when the patch left the blueprint exactly as it was. */
  readonly changed: boolean;
  readonly kind: BlueprintKind;
  /** The new blueprint when changed, otherwise the unchanged current one. */
  readonly blueprint: KindBlueprint;
  /** The revision `blueprint` carries: previous + 1 when changed, unchanged otherwise. */
  readonly revision: number;
  /** One short sentence for the person, written by the model. May be empty. */
  readonly summary: string;
  /** Number of ops applied (0 for a no-op). */
  readonly applied: number;
  readonly attempts: number;
  /** Tokens summed over every attempt. This is what gets priced. */
  readonly usage: EditTokenUsage;
}

/** Sorted-key JSON, so two blueprints with the same content compare equal whatever their key order. */
function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, nested) => {
    if (nested !== null && typeof nested === "object" && !Array.isArray(nested)) {
      const source = nested as Record<string, unknown>;
      const sorted: Record<string, unknown> = {};
      for (const key of Object.keys(source).sort()) {
        sorted[key] = source[key];
      }
      return sorted;
    }
    return nested;
  });
}

/** Same content, ignoring the revision number (which a successful patch always bumps). */
function sameContent(before: KindBlueprint, after: KindBlueprint): boolean {
  const strip = (blueprint: KindBlueprint): Record<string, unknown> => {
    const copy = { ...(blueprint as unknown as Record<string, unknown>) };
    delete copy.revision;
    return copy;
  };
  return canonicalJson(strip(before)) === canonicalJson(strip(after));
}

function readSummary(modelInput: unknown): string {
  if (typeof modelInput !== "object" || modelInput === null) {
    return "";
  }
  const summary = (modelInput as Record<string, unknown>).summary;
  return typeof summary === "string" ? summary.trim().slice(0, MAX_SUMMARY_CHARS) : "";
}

function describeFailure(failure: ApplyPatchFailure): string {
  let text: string;
  switch (failure.code) {
    case "op_failed":
      text = `Op #${failure.opIndex + 1} could not be applied: ${failure.message}.`;
      break;
    case "invalid_patch":
    case "invalid_result":
      text = `${failure.code === "invalid_patch" ? "The patch is malformed" : "The blueprint would be invalid after the patch"}: ${failure.issues
        .map((issue) => `${issue.path}: ${issue.message}`)
        .join("; ")}.`;
      break;
    default:
      text = "The patch could not be applied.";
  }
  return `${text} Nothing was changed. Call ${"the tool"} again with a corrected patch that fixes this.`.slice(
    0,
    MAX_FEEDBACK_CHARS,
  );
}

type ToolUseBlock = Extract<Anthropic.Message["content"][number], { type: "tool_use" }>;

/**
 * Runs one chat edit. Returns an outcome (changed or not) or throws BlueprintEditError.
 * Never touches the database and never charges anyone.
 */
export async function editBlueprint(input: EditBlueprintInput): Promise<EditBlueprintOutcome> {
  const editable = assertEditableBlueprint(input.blueprint);
  const { kind, data } = editable;
  const generation = getPatchGeneration(kind);
  const anthropic = getClient();

  const messages: Anthropic.MessageParam[] = [
    { role: "user", content: buildPatchUserMessage(data, data.revision, input.instruction) },
  ];
  const usages: EditTokenUsage[] = [];

  for (let attempt = 1; attempt <= MAX_EDIT_ATTEMPTS; attempt += 1) {
    let response: Anthropic.Message;
    try {
      response = await anthropic.messages.create({
        model: input.apiModelId,
        max_tokens: PATCH_MAX_OUTPUT_TOKENS,
        system: generation.systemPrompt,
        messages,
        tools: [generation.tool],
        tool_choice: { type: "tool", name: generation.toolName },
      });
    } catch (error) {
      console.error("[blueprint-edit] request failed", error);
      throw attachUpstreamDetail(
        new BlueprintEditError(
          502,
          "edit_upstream_error",
          "The AI engine couldn't be reached. Try again in a moment.",
          usages.length > 0 ? sumUsage(usages) : NO_USAGE,
        ),
        error,
      );
    }

    usages.push({ inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens });

    // A cut-off tool call is truncated JSON. Retrying would only cut off again.
    if (response.stop_reason === "max_tokens") {
      console.error("[blueprint-edit] patch hit max_tokens", { kind, outputTokens: response.usage.output_tokens });
      throw new BlueprintEditError(
        502,
        "edit_too_large",
        "That change is too big to make in one step. Try asking for a smaller change.",
        sumUsage(usages),
      );
    }

    const toolUse = response.content.find(
      (block): block is ToolUseBlock => block.type === "tool_use" && block.name === generation.toolName,
    );
    if (toolUse === undefined) {
      console.error("[blueprint-edit] no tool_use block", { kind, stopReason: response.stop_reason });
      throw new BlueprintEditError(
        502,
        "edit_no_output",
        "The AI engine didn't return a change. Try again.",
        sumUsage(usages),
      );
    }

    // base_revision is ours to set, never the model's.
    const result: ApplyPatchResult = applyBlueprintPatch(data, withPatchServerFields(toolUse.input, data.revision));

    // The project compiles with strict off, where this union does not narrow, so cast explicitly.
    if (result.ok === true) {
      const success = result as Extract<ApplyPatchResult, { ok: true }>;
      const usage = sumUsage(usages);

      if (sameContent(data, success.blueprint)) {
        return {
          changed: false,
          kind,
          blueprint: data,
          revision: data.revision,
          summary: readSummary(toolUse.input),
          applied: 0,
          attempts: attempt,
          usage,
        };
      }
      return {
        changed: true,
        kind,
        blueprint: success.blueprint,
        revision: success.revision,
        summary: readSummary(toolUse.input),
        applied: success.applied,
        attempts: attempt,
        usage,
      };
    }

    const failure = result as ApplyPatchFailure;

    // These two mean our own code is inconsistent, not that the model made a mistake.
    if (failure.code === "revision_conflict" || failure.code === "invalid_blueprint") {
      console.error("[blueprint-edit] unexpected apply failure", { kind, code: failure.code });
      throw new BlueprintEditError(
        500,
        "edit_internal_error",
        "Something went wrong while applying that change.",
        sumUsage(usages),
      );
    }

    console.error("[blueprint-edit] patch rejected", { kind, attempt, code: failure.code });

    if (attempt === MAX_EDIT_ATTEMPTS) {
      throw new BlueprintEditError(
        422,
        "edit_not_applied",
        "I couldn't apply that change safely, so nothing was changed. Try rephrasing it or asking for a smaller change.",
        sumUsage(usages),
      );
    }

    // One retry: show the model its own answer and exactly why it was rejected.
    messages.push({ role: "assistant", content: response.content as Anthropic.MessageParam["content"] });
    messages.push({
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: toolUse.id,
          is_error: true,
          content: describeFailure(failure),
        },
      ],
    });
  }

  // Unreachable: the loop always returns or throws. Kept so a future change can't fall through silently.
  throw new BlueprintEditError(500, "edit_internal_error", "Something went wrong while applying that change.", sumUsage(usages));
}
