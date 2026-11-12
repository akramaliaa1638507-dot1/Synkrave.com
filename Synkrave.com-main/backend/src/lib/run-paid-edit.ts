import { and, eq, sql } from "drizzle-orm";
import type { Response } from "express";
import { DEFAULT_MODEL_ID, getRunnableModel } from "../config/models";
import { getPlan } from "../config/plans";
import { db, generationHistory, projects } from "../db";
import type { MembershipTier } from "../db/schema";
import {
  BlueprintEditError,
  assertEditableBlueprint,
  editBlueprint,
  estimateEditWorstCaseUsage,
  type EditBlueprintOutcome,
} from "./blueprint-edit";
import { computeEditCharge, estimateMaxEditCredits, type EditTokenUsage } from "./edit-pricing";
import { failureDetail } from "./failure-detail";
import { failStalePendingRuns } from "./generationQuota";
import { HttpError } from "./http";
import { InsufficientTokensError, consumeTokens, getTokenBalance, refundGeneration } from "./tokenWallet";

/**
 * The paid blueprint edit pipeline, shared by POST /api/projects/:projectId/edit (chat edits)
 * and the Bug Fixer's POST /api/projects/:projectId/fix. It was moved here unchanged from
 * routes/projectEdit.ts so both routes bill, refund and save in exactly the same way.
 *
 * The caller (the route) owns: authentication, the paid-tier gate (assertPaidEditTier), parsing
 * the request, and normalizing the instruction (normalizeInstruction). It then calls
 * runPaidEdit(), and sends the result: sendRevisionConflict() when `conflict` is true, otherwise
 * a 200 with `body`.
 *
 * Order of events, and why:
 *   1. Gates that cost nothing: project is yours and active, blueprint is a valid V2 one,
 *      baseRevision matches (conflict), model is runnable, balance covers the worst case.
 *   2. Insert a `pending` generation_history row (the audit trail for this edit).
 *   3. Call the model. Nothing has been charged yet, so a model failure needs no refund.
 *   4. No-op patch: log it, charge nothing, save nothing.
 *   5. Real change: charge the exact token cost, then save with a compare-and-swap on the
 *      revision inside the same transaction that completes the history row. If another tab
 *      saved first, the charge is refunded and the result is a conflict.
 *
 * Billing detail: the charge is 2x the provider cost (PROFIT_MARGIN_MULTIPLIER in
 * lib/edit-pricing.ts), converted to credits at the credit price of the user's own tier
 * (user.tier), for the balance check and for the final charge alike. The wallet is charged the
 * precise credits, but generation_history.run_cost is clamped to 1..20 because of the
 * generation_history_run_cost_range CHECK constraint. generation_token_draws is the real ledger
 * of what was taken from the wallet.
 *
 * Chat history: the model's one-line summary of each finished edit is stored in
 * generation_history.edit_summary (null when the model gave none, and for failed edits).
 */

const MAX_RUN_COST_ROW = 20;
const MIN_RUN_COST_ROW = 1;
const MICRO = 1_000_000;
const MAX_EDIT_SUMMARY_CHARS = 1000;

export interface RunPaidEditInput {
  readonly user: { readonly id: string; readonly tier: MembershipTier };
  readonly projectId: string;
  /** Already normalized with normalizeInstruction. This is what the model receives. */
  readonly instruction: string;
  /** Stored in generation_history.prompt instead of the instruction (for example "Check & fix: ..."). */
  readonly historyPrompt?: string;
  readonly baseRevision: number;
  readonly model?: string;
}

export interface PaidEditBody {
  readonly success: true;
  readonly changed: boolean;
  readonly generationId: string;
  readonly projectId: string;
  readonly kind: string;
  readonly revision: number;
  readonly summary: string;
  readonly applied: number;
  readonly attempts: number;
  readonly creditsCharged: number;
  readonly blueprint: unknown;
}

/**
 * Flat on purpose: the project compiles with strict off, where unions do not narrow.
 * conflict true  -> send sendRevisionConflict(res, currentRevision); body is null.
 * conflict false -> send 200 with body.
 */
export interface PaidEditResult {
  readonly conflict: boolean;
  readonly currentRevision: number;
  readonly body: PaidEditBody | null;
}

/** Paid tiers only. Free gets a clear upgrade signal instead of a generic 403. */
export function assertPaidEditTier(tier: MembershipTier): void {
  if (getPlan(tier).limit.kind !== "monthly") {
    throw new HttpError(403, "upgrade_required", "Chat edits are available on paid plans. Upgrade to edit your blueprint by chat.");
  }
}

/** 409 body keeps the usual error shape and adds currentRevision so the app can reload. */
export function sendRevisionConflict(res: Response, currentRevision: number): void {
  res.status(409).json({
    error: {
      code: "revision_conflict",
      message: "This blueprint was changed somewhere else. Reload it and try your edit again.",
      currentRevision,
    },
  });
}

export function clampRunCost(credits: number): number {
  return Math.min(MAX_RUN_COST_ROW, Math.max(MIN_RUN_COST_ROW, credits));
}

/** The summary as stored: trimmed, capped to the column's CHECK limit, null when empty. */
export function summaryOrNull(summary: string): string | null {
  const trimmed = summary.trim();
  return trimmed.length === 0 ? null : trimmed.slice(0, MAX_EDIT_SUMMARY_CHARS);
}

/** Provider cost in micro-USD for the history row. Never throws: logging must not hide the real error. */
export function costMicroUsdOrNull(apiModelId: string, usage: EditTokenUsage | undefined): number | null {
  if (usage === undefined) {
    return null;
  }
  try {
    return Math.round(computeEditCharge(apiModelId, usage).providerCostUsd * MICRO);
  } catch {
    return null;
  }
}

/** Marks the pending row failed. Swallows its own errors so the original failure is the one the caller sees. */
export async function markFailed(
  generationId: string,
  apiModelId: string,
  message: string,
  detail: string | null,
  usage: EditTokenUsage | undefined,
): Promise<void> {
  try {
    await db
      .update(generationHistory)
      .set({
        status: "failed",
        errorMessage: message.slice(0, 500),
        errorDetail: detail,
        completedAt: new Date(),
        ...(usage !== undefined
          ? {
              inputTokens: usage.inputTokens,
              outputTokens: usage.outputTokens,
              costMicroUsd: costMicroUsdOrNull(apiModelId, usage),
            }
          : {}),
      })
      .where(eq(generationHistory.id, generationId));
  } catch (error) {
    console.error("[project-edit] could not mark run failed", { generationId, error });
  }
}

export async function safeRefund(generationId: string): Promise<void> {
  try {
    await refundGeneration(generationId);
  } catch (error) {
    // A failed refund must be loud: someone has to fix this balance by hand.
    console.error("[project-edit] REFUND FAILED, fix balance manually", { generationId, error });
  }
}

export async function readCurrentRevision(projectId: string, userId: string): Promise<number> {
  const [row] = await db
    .select({ revision: sql<number | null>`(${projects.latestBlueprint} ->> 'revision')::int` })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
  return Number(row?.revision ?? 1);
}

export async function runPaidEdit(input: RunPaidEditInput): Promise<PaidEditResult> {
  const { user, projectId, instruction, baseRevision } = input;

  // 1c. The project must exist and belong to this user. Same 404 either way, so ids can't be probed.
  const [project] = await db
    .select({
      id: projects.id,
      status: projects.status,
      latestBlueprint: projects.latestBlueprint,
    })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, user.id)));
  if (project === undefined) {
    throw new HttpError(404, "project_not_found", "Project not found.");
  }
  if (project.status !== "active") {
    throw new HttpError(409, "project_archived", "This project is archived. Restore it to edit it.");
  }

  // 1d. Legacy V1 and broken blueprints are rejected here (422), before any model call.
  const editable = assertEditableBlueprint(project.latestBlueprint);

  // 1e. Strict version control: the tab must be looking at the latest revision.
  if (editable.data.revision !== baseRevision) {
    return { conflict: true, currentRevision: editable.data.revision, body: null };
  }

  // 1f. Model.
  const runnableModel = getRunnableModel(input.model ?? DEFAULT_MODEL_ID);
  if (runnableModel === undefined) {
    throw new HttpError(403, "model_unavailable", "This AI engine isn't available yet. Pick a different one.");
  }
  const apiModelId = runnableModel.apiModelId;

  // 1g. Balance check against the worst case. Reads only, deducts nothing.
  await failStalePendingRuns(user.id);
  const worstCase = estimateEditWorstCaseUsage(editable, instruction);
  const maxCredits = estimateMaxEditCredits(apiModelId, worstCase.inputTokens, worstCase.outputTokens, user.tier);
  const balance = await getTokenBalance(user.id);
  if (balance < maxCredits) {
    throw new HttpError(
      403,
      "plan_limit_reached",
      `You don't have enough credits for this edit. You have ${balance} left and an edit can need up to ${maxCredits}.`,
    );
  }

  // 2. Audit row. runCost is a placeholder until the real cost is known.
  const [row] = await db
    .insert(generationHistory)
    .values({
      userId: user.id,
      projectId,
      templateId: null,
      tierAtGeneration: user.tier,
      prompt: input.historyPrompt ?? instruction,
      model: runnableModel.id,
      status: "pending",
      runCost: MIN_RUN_COST_ROW,
    })
    .returning({ id: generationHistory.id });
  if (row === undefined) {
    throw new HttpError(500, "internal_error", "Could not start the edit.");
  }
  const generationId = row.id;

  // 3. Model call. Nothing is charged yet, so a failure only needs the row closed out.
  let outcome: EditBlueprintOutcome;
  try {
    outcome = await editBlueprint({ apiModelId, blueprint: project.latestBlueprint, instruction });
  } catch (error) {
    const usage = error instanceof BlueprintEditError ? error.usage : undefined;
    const message = error instanceof HttpError ? error.message : "The AI engine failed to edit the blueprint.";
    await markFailed(generationId, apiModelId, message, failureDetail(error), usage);
    throw error;
  }

  // 4 and 5. Settle: price it, charge it, save it.
  let charged = false;
  try {
    const charge = computeEditCharge(apiModelId, outcome.usage, user.tier);
    const costMicroUsd = Math.round(charge.providerCostUsd * MICRO);
    const editSummary = summaryOrNull(outcome.summary);

    // No-op: the provider cost us money, the customer pays nothing and nothing is saved.
    if (!outcome.changed) {
      await db
        .update(generationHistory)
        .set({
          status: "completed",
          blueprint: outcome.blueprint,
          editSummary,
          inputTokens: outcome.usage.inputTokens,
          outputTokens: outcome.usage.outputTokens,
          costMicroUsd,
          runCost: MIN_RUN_COST_ROW,
          completedAt: new Date(),
        })
        .where(eq(generationHistory.id, generationId));

      return {
        conflict: false,
        currentRevision: outcome.revision,
        body: {
          success: true,
          changed: false,
          generationId,
          projectId,
          kind: outcome.kind,
          revision: outcome.revision,
          summary: outcome.summary,
          applied: 0,
          attempts: outcome.attempts,
          creditsCharged: 0,
          blueprint: outcome.blueprint,
        },
      };
    }

    // Real change: charge the precise amount first, then save.
    await consumeTokens(user.id, generationId, charge.credits);
    charged = true;

    const saved = await db.transaction(async (tx: any) => {
      // Compare-and-swap. Matches only if the stored revision is still the one we edited.
      const updated = await tx
        .update(projects)
        .set({ latestBlueprint: outcome.blueprint })
        .where(
          and(
            eq(projects.id, projectId),
            eq(projects.userId, user.id),
            eq(projects.status, "active"),
            sql`coalesce((${projects.latestBlueprint} ->> 'revision')::int, 1) = ${editable.data.revision}`,
          ),
        )
        .returning({ id: projects.id });
      if (updated.length === 0) {
        return false;
      }

      await tx
        .update(generationHistory)
        .set({
          status: "completed",
          blueprint: outcome.blueprint,
          editSummary,
          inputTokens: outcome.usage.inputTokens,
          outputTokens: outcome.usage.outputTokens,
          costMicroUsd,
          runCost: clampRunCost(charge.credits),
          completedAt: new Date(),
        })
        .where(eq(generationHistory.id, generationId));
      return true;
    });

    if (!saved) {
      // Another tab saved while the model was working. Give the credits back.
      await safeRefund(generationId);
      charged = false;
      await markFailed(
        generationId,
        apiModelId,
        "Blueprint changed while the edit was running.",
        "revision_conflict_during_edit",
        outcome.usage,
      );
      return { conflict: true, currentRevision: await readCurrentRevision(projectId, user.id), body: null };
    }

    return {
      conflict: false,
      currentRevision: outcome.revision,
      body: {
        success: true,
        changed: true,
        generationId,
        projectId,
        kind: outcome.kind,
        revision: outcome.revision,
        summary: outcome.summary,
        applied: outcome.applied,
        attempts: outcome.attempts,
        creditsCharged: charge.credits,
        blueprint: outcome.blueprint,
      },
    };
  } catch (error) {
    if (charged) {
      await safeRefund(generationId);
    }
    const failure =
      error instanceof InsufficientTokensError
        ? new HttpError(
            403,
            "plan_limit_reached",
            `You don't have enough credits for this edit. You have ${error.available} left.`,
          )
        : error;
    const message = failure instanceof HttpError ? failure.message : "The edit couldn't be saved.";
    await markFailed(generationId, apiModelId, message, failureDetail(failure), outcome.usage);
    throw failure;
  }
  }
