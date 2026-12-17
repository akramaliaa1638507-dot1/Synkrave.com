import { and, asc, count, desc, eq } from "drizzle-orm";
import { db } from "../db";
import { buildEdits, type BuildEditRow, type BuildEditStatus } from "../db/schema/build-edits";
import { buildFiles, buildJobs, type BuildJobRow } from "../db/schema/build-jobs";
import { buildSpecs } from "../db/schema/build-specs";
import { applyEdits, changesOf, editOpsSchema, revertFiles, type EditOp, type FileChange } from "./edit-ops";
import type { FileMap } from "./generator";
import type { UsageTotals } from "./job-cost";
import type { BuildTarget, StoredBuildSpec } from "./spec-schema";

/**
 * Database side of chat fixes (phase 17): reading a build's files, saving proposals, and the three
 * decisions (accept, reject, undo). The decisions that change files run in one transaction that first
 * locks the build's row, so two requests for the same build cannot interleave and the stored file set
 * never ends up half changed.
 *
 * Version history = the accepted edits of a build in order of decided_at, each with the saved "before" of
 * its files. Undo takes back only the NEWEST accepted edit that is still accepted, so it can never conflict
 * with a later edit. There is no redo.
 *
 * Not run by the assistant (no database in its environment). The route test in tests/db/build-edit-routes.test.ts
 * runs it against PGlite in CI.
 */

// The db export is loosely typed (a Proxy typed as any, db/client.ts), so a transaction handle is too.
// This is the same approach as lib/tokenWallet.ts.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Tx = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Reader = any;

export async function loadJobFor(userId: string, jobId: string): Promise<BuildJobRow | undefined> {
  const [job] = await db.select().from(buildJobs).where(eq(buildJobs.id, jobId)).limit(1);
  return job !== undefined && job.userId === userId ? job : undefined;
}

export async function loadSpecOf(specId: string): Promise<StoredBuildSpec | undefined> {
  const [row] = await db.select({ spec: buildSpecs.spec }).from(buildSpecs).where(eq(buildSpecs.id, specId)).limit(1);
  return (row?.spec ?? undefined) as StoredBuildSpec | undefined;
}

export async function loadFileMap(jobId: string, reader: Reader = db): Promise<FileMap> {
  const rows = await reader
    .select({ path: buildFiles.path, content: buildFiles.content })
    .from(buildFiles)
    .where(eq(buildFiles.jobId, jobId))
    .orderBy(asc(buildFiles.path));
  return Object.fromEntries(rows.map((r: { path: string; content: string }) => [r.path, r.content]));
}

export async function countEdits(jobId: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(buildEdits).where(eq(buildEdits.jobId, jobId));
  return Number(row?.n ?? 0);
}

export async function hasOpenProposal(jobId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: buildEdits.id })
    .from(buildEdits)
    .where(and(eq(buildEdits.jobId, jobId), eq(buildEdits.status, "proposed")))
    .limit(1);
  return row !== undefined;
}

export async function getEdit(userId: string, jobId: string, editId: string): Promise<BuildEditRow | undefined> {
  const [row] = await db
    .select()
    .from(buildEdits)
    .where(and(eq(buildEdits.id, editId), eq(buildEdits.jobId, jobId), eq(buildEdits.userId, userId)))
    .limit(1);
  return row;
}

export async function listEdits(jobId: string, limit = 50): Promise<BuildEditRow[]> {
  return db.select().from(buildEdits).where(eq(buildEdits.jobId, jobId)).orderBy(desc(buildEdits.createdAt)).limit(limit);
}

interface NewEditBase {
  userId: string;
  jobId: string;
  instruction: string;
  model: string;
  attempts: number;
  usage: UsageTotals;
  costMicroUsd: number;
}

export async function insertProposal(
  input: NewEditBase & { summary: string; note: string | undefined; ops: EditOp[]; changes: FileChange[] },
): Promise<BuildEditRow> {
  const [row] = await db
    .insert(buildEdits)
    .values({
      userId: input.userId,
      jobId: input.jobId,
      status: "proposed",
      instruction: input.instruction,
      summary: input.summary.slice(0, 400),
      note: input.note === undefined ? null : input.note.slice(0, 600),
      ops: input.ops,
      changes: input.changes,
      model: input.model,
      attempts: input.attempts,
      inputTokens: input.usage.inputTokens,
      outputTokens: input.usage.outputTokens,
      cacheWriteTokens: input.usage.cacheWriteTokens,
      cacheReadTokens: input.usage.cacheReadTokens,
      costMicroUsd: input.costMicroUsd,
    })
    .returning();
  if (row === undefined) throw new Error("insertProposal: insert returned no row");
  return row;
}

/** A paid attempt that gave nothing usable. Kept so its tokens are on the books and it counts towards the cap. */
export async function insertFailedAttempt(input: NewEditBase & { errorCode: string; errorMessage: string }): Promise<void> {
  await db.insert(buildEdits).values({
    userId: input.userId,
    jobId: input.jobId,
    status: "failed",
    instruction: input.instruction,
    ops: [],
    changes: [],
    model: input.model,
    attempts: input.attempts,
    inputTokens: input.usage.inputTokens,
    outputTokens: input.usage.outputTokens,
    cacheWriteTokens: input.usage.cacheWriteTokens,
    cacheReadTokens: input.usage.cacheReadTokens,
    costMicroUsd: input.costMicroUsd,
    errorCode: input.errorCode.slice(0, 60),
    errorMessage: input.errorMessage.slice(0, 500),
    decidedAt: new Date(),
  });
}

export type DecisionResult =
  { ok: true; edit: BuildEditRow; changes: FileChange[] } | { ok: false; status: number; code: string; message: string };

const refuse = (status: number, code: string, message: string): DecisionResult => ({ ok: false, status, code, message });

async function lockJob(tx: Tx, jobId: string): Promise<BuildJobRow | undefined> {
  const [job] = await tx.select().from(buildJobs).where(eq(buildJobs.id, jobId)).for("update").limit(1);
  return job;
}

async function writeFile(tx: Tx, jobId: string, path: string, content: string | undefined): Promise<void> {
  if (content === undefined) {
    await tx.delete(buildFiles).where(and(eq(buildFiles.jobId, jobId), eq(buildFiles.path, path)));
    return;
  }
  await tx
    .insert(buildFiles)
    .values({ jobId, path, content, bytes: Buffer.byteLength(content, "utf8"), groupKey: "edit" })
    .onConflictDoUpdate({ target: [buildFiles.jobId, buildFiles.path], set: { content, bytes: Buffer.byteLength(content, "utf8") } });
}

async function setStatus(
  tx: Tx,
  editId: string,
  status: BuildEditStatus,
  extra: { before?: Record<string, string | null> } = {},
): Promise<BuildEditRow> {
  const [row] = await tx
    .update(buildEdits)
    .set({ status, decidedAt: new Date(), ...(extra.before === undefined ? {} : { before: extra.before }) })
    .where(eq(buildEdits.id, editId))
    .returning();
  if (row === undefined) throw new Error("setStatus: update returned no row");
  return row;
}

export async function acceptEdit(userId: string, jobId: string, editId: string, target: BuildTarget): Promise<DecisionResult> {
  return db.transaction(async (tx: Tx) => {
    if ((await lockJob(tx, jobId))?.userId !== userId) return refuse(404, "not_found", "That build doesn't exist.");
    const [edit] = await tx
      .select()
      .from(buildEdits)
      .where(and(eq(buildEdits.id, editId), eq(buildEdits.jobId, jobId)))
      .limit(1);
    if (edit === undefined) return refuse(404, "edit_not_found", "That fix doesn't exist.");
    if (edit.status !== "proposed") return refuse(409, "edit_not_open", "That fix was already decided.");

    const ops = editOpsSchema.safeParse(edit.ops);
    if (!ops.success) return refuse(409, "edit_unreadable", "That fix can't be applied.");
    const current = await loadFileMap(jobId, tx);
    const applied = applyEdits(current, ops.data, target);
    if (!applied.ok) return refuse(409, "edit_stale", "The project changed since this fix was proposed. Reject it and ask again.");

    for (const path of applied.touched) await writeFile(tx, jobId, path, applied.files[path]);
    const saved = await setStatus(tx, editId, "accepted", { before: applied.before });
    return { ok: true, edit: saved, changes: changesOf(applied.before, applied.files) };
  });
}

export async function rejectEdit(userId: string, jobId: string, editId: string): Promise<DecisionResult> {
  return db.transaction(async (tx: Tx) => {
    if ((await lockJob(tx, jobId))?.userId !== userId) return refuse(404, "not_found", "That build doesn't exist.");
    const [edit] = await tx
      .select()
      .from(buildEdits)
      .where(and(eq(buildEdits.id, editId), eq(buildEdits.jobId, jobId)))
      .limit(1);
    if (edit === undefined) return refuse(404, "edit_not_found", "That fix doesn't exist.");
    if (edit.status !== "proposed") return refuse(409, "edit_not_open", "That fix was already decided.");
    return { ok: true, edit: await setStatus(tx, editId, "rejected"), changes: [] };
  });
}

export async function undoEdit(userId: string, jobId: string, editId: string): Promise<DecisionResult> {
  return db.transaction(async (tx: Tx) => {
    if ((await lockJob(tx, jobId))?.userId !== userId) return refuse(404, "not_found", "That build doesn't exist.");
    const [newest] = await tx
      .select()
      .from(buildEdits)
      .where(and(eq(buildEdits.jobId, jobId), eq(buildEdits.status, "accepted")))
      .orderBy(desc(buildEdits.decidedAt), desc(buildEdits.createdAt))
      .limit(1);
    if (newest === undefined || newest.id !== editId) {
      return refuse(409, "edit_not_latest", "Only the most recent accepted fix can be undone.");
    }
    const before = newest.before as Record<string, string | null> | null;
    if (before === null) return refuse(409, "edit_unreadable", "That fix can't be undone.");

    const current = await loadFileMap(jobId, tx);
    const restored = revertFiles(current, before);
    for (const path of Object.keys(before)) await writeFile(tx, jobId, path, restored[path]);
    return {
      ok: true,
      edit: await setStatus(tx, editId, "undone"),
      changes: changesOf(Object.fromEntries(Object.keys(before).map((p) => [p, current[p] ?? null])), restored),
    };
  });
}
