import { and, eq } from "drizzle-orm";
import { z } from "zod/v4";
import { getRunnableModel } from "../config/models";
import { db, generationHistory, isUsableBlueprint } from "../db";
import { generateBlueprint, generateKindBlueprint } from "./anthropic";
import { failureDetail } from "./failure-detail";
import { HttpError } from "./http";
import { refundGeneration } from "./tokenWallet";

/**
 * The work behind one async generation. The Inngest function (lib/inngest/functions.ts) only
 * wires these two functions into steps, so the logic can be tested without Inngest.
 *
 * Money rules are the same as the synchronous POST /api/generate:
 *   - credits are spent by the start route BEFORE the event is sent (consumeTokens)
 *   - a failed run is marked failed and refunded (refundGeneration), in one transaction
 *   - a row that is no longer "pending" is never touched again. failStalePendingRuns may have
 *     failed and refunded it already, and this job must not undo that.
 */

export const generationJobSchema = z.object({
  generationId: z.uuid(),
  /** The public model id (what generation_history.model stores), not the provider model string. */
  modelId: z.string().min(1).max(100),
  schemaVersion: z.literal(2).optional(),
  /** Required when schemaVersion is 2. */
  kind: z.enum(["website", "automation", "agent"]).optional(),
});

export type GenerationJobData = z.infer<typeof generationJobSchema>;

export function parseJobData(raw: unknown): GenerationJobData {
  return generationJobSchema.parse(raw);
}

/** Small and JSON-safe on purpose: it is stored by Inngest as the step result. */
export type ModelStepResult =
  | { ok: true; usable: boolean }
  | { ok: false; skipped: boolean; message: string; detail: string | null };

const GENERIC_FAILURE = "The AI engine failed to generate a blueprint.";

function skipped(message: string): ModelStepResult {
  return { ok: false, skipped: true, message, detail: null };
}

/**
 * Step 1. Calls the model and, on success, saves the blueprint on the same row. It does not
 * throw for model problems (a thrown error would make Inngest retry and call the paid model a
 * second time). It reports them in the result and the next step fails the run and refunds it.
 * It does throw for database errors, so those are retried.
 */
export async function runModelStep(raw: unknown): Promise<ModelStepResult> {
  const data = parseJobData(raw);

  const [row] = await db
    .select({ status: generationHistory.status, prompt: generationHistory.prompt })
    .from(generationHistory)
    .where(eq(generationHistory.id, data.generationId))
    .limit(1);

  if (row === undefined || row.status !== "pending") {
    return skipped("This run is no longer pending.");
  }

  const runnableModel = getRunnableModel(data.modelId);
  if (runnableModel === undefined) {
    return { ok: false, skipped: false, message: "This AI engine isn't available yet.", detail: null };
  }

  let generated;
  try {
    if (data.schemaVersion === 2) {
      if (data.kind === undefined) {
        throw new HttpError(500, "generation_not_ready", "This blueprint type is temporarily unavailable.");
      }
      generated = await generateKindBlueprint(runnableModel.apiModelId, row.prompt, data.kind);
    } else {
      generated = await generateBlueprint(runnableModel.apiModelId, row.prompt);
    }
  } catch (error) {
    const message = error instanceof HttpError ? error.message : GENERIC_FAILURE;
    return { ok: false, skipped: false, message, detail: failureDetail(error) };
  }

  // Guarded: only a still-pending row is completed.
  const saved = await db
    .update(generationHistory)
    .set({
      status: "completed",
      blueprint: generated.blueprint,
      inputTokens: generated.inputTokens,
      outputTokens: generated.outputTokens,
      completedAt: new Date(),
    })
    .where(and(eq(generationHistory.id, data.generationId), eq(generationHistory.status, "pending")))
    .returning({ id: generationHistory.id });

  if (saved.length === 0) {
    console.warn("[generation-job] result discarded, run was no longer pending", { generationId: data.generationId });
    return skipped("This run is no longer pending.");
  }

  return { ok: true, usable: isUsableBlueprint(generated.blueprint) };
}

/**
 * Step 2 (failure path). Marks the run failed and refunds what it drew, in ONE transaction.
 * Refunds only if this call is the one that moved the row from pending to failed, so a run that
 * failStalePendingRuns already failed and refunded is not refunded twice. refundGeneration is
 * also idempotent per draw. Safe to retry. Free-tier runs drew nothing, so the refund is a no-op.
 */
export async function failGeneration(generationId: string, message: string, detail: string | null): Promise<boolean> {
  return db.transaction(async (tx: any) => {
    const failed: Array<{ id: string }> = await tx
      .update(generationHistory)
      .set({
        status: "failed",
        errorMessage: message.slice(0, 500),
        errorDetail: detail,
        completedAt: new Date(),
      })
      .where(and(eq(generationHistory.id, generationId), eq(generationHistory.status, "pending")))
      .returning({ id: generationHistory.id });

    if (failed.length === 0) return false;
    await refundGeneration(generationId, tx);
    return true;
  });
}
