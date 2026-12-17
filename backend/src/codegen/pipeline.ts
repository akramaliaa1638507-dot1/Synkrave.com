import { and, asc, eq, inArray, lt } from "drizzle-orm";
import { getRunnableModel } from "../config/models";
import { db } from "../db";
import { buildFiles, buildJobs, type BuildJobRow } from "../db/schema/build-jobs";
import { buildSpecs } from "../db/schema/build-specs";
import { failureDetail } from "../lib/failure-detail";
import { HttpError } from "../lib/http";
import { acceptGroupFiles, checkPlan, getGenerator, type FilePlanGroup } from "./generator";
import { buildGroupPrompt, buildRepairPrompt } from "./group-prompt";
import { addUsage, costMicroUsd, wouldPassCap, worstCaseCallMicroUsd, type UsageTotals } from "./job-cost";
import { callGroup, GroupCallError } from "./group-call";
import { FILE_LIMITS, groupMaxTokens, jobCostCapMicroUsd, maxFixAttempts, STALE_JOB_MS } from "./limits";
import type { BuildTarget, StoredBuildSpec } from "./spec-schema";
import { describeProblems, errorsOf, isSafePath, validateFileSet, type FileProblem, type GeneratedFile } from "./validate-files";

/**
 * The work behind one code generation job (phase 10). build-inngest.ts only wires these
 * functions into Inngest steps, so all the logic can be tested without Inngest.
 *
 * Steps, in order: plan, group 0..n, validate (and repair, a bounded number of times), finish.
 *
 * Rules that protect money, copied from the blueprint pipeline (lib/generation-job.ts):
 *   - A model failure does NOT throw. It is reported in the step result and the next step fails the
 *     job. A thrown error would make Inngest retry the step and pay for the model call twice.
 *   - Database errors DO throw, so they are retried.
 *   - A job that is no longer pending or running is never touched again.
 *   - No model call starts if its worst case could take the job past its cost cap.
 *   - A step that already finished returns early, so a retried step does not repeat paid work.
 * Nobody is charged in this phase (phase 17). failBuildJob is the one place a refund would hook in.
 */

export type StepFailure = { ok: false; skipped: boolean; code: string; message: string; detail: string | null };
export type StepOk<T extends object = object> = { ok: true } & T;

const skippedResult = (message: string): StepFailure => ({ ok: false, skipped: true, code: "skipped", message, detail: null });
const failure = (code: string, message: string, detail: string | null = null): StepFailure => ({
  ok: false,
  skipped: false,
  code,
  message,
  detail,
});

export async function createBuildJob(input: { userId: string; specId: string; target: BuildTarget; model: string }): Promise<BuildJobRow> {
  const [row] = await db
    .insert(buildJobs)
    .values({
      userId: input.userId,
      specId: input.specId,
      target: input.target,
      status: "pending",
      stage: "queued",
      model: input.model,
      maxFixAttempts: maxFixAttempts(),
      costCapMicroUsd: jobCostCapMicroUsd(),
    })
    .returning();
  if (row === undefined) {
    throw new Error("createBuildJob: insert returned no row");
  }
  return row;
}

async function loadJob(jobId: string): Promise<BuildJobRow | undefined> {
  const [row] = await db.select().from(buildJobs).where(eq(buildJobs.id, jobId)).limit(1);
  return row;
}

async function loadSpec(specId: string): Promise<StoredBuildSpec | undefined> {
  const [row] = await db.select({ spec: buildSpecs.spec }).from(buildSpecs).where(eq(buildSpecs.id, specId)).limit(1);
  return (row?.spec ?? undefined) as StoredBuildSpec | undefined;
}

async function loadFiles(jobId: string): Promise<GeneratedFile[]> {
  const rows = await db
    .select({ path: buildFiles.path, content: buildFiles.content })
    .from(buildFiles)
    .where(eq(buildFiles.jobId, jobId))
    .orderBy(asc(buildFiles.path));
  return rows;
}

/** Files that can be stored: safe path, within the size limit, and no NUL character (Postgres text cannot hold one). */
function storable(files: readonly GeneratedFile[]): GeneratedFile[] {
  return files.filter((f) => isSafePath(f.path) && f.content.length <= FILE_LIMITS.maxFileChars && !f.content.includes("\u0000"));
}

function totalsOf(job: BuildJobRow): UsageTotals {
  return {
    inputTokens: job.inputTokens,
    outputTokens: job.outputTokens,
    cacheWriteTokens: job.cacheWriteTokens,
    cacheReadTokens: job.cacheReadTokens,
  };
}

function bookUsage(job: BuildJobRow, usage: UsageTotals, rates: { inputUsdPerMTok: number; outputUsdPerMTok: number }) {
  const totals = addUsage(totalsOf(job), usage);
  return {
    inputTokens: totals.inputTokens,
    outputTokens: totals.outputTokens,
    cacheWriteTokens: totals.cacheWriteTokens,
    cacheReadTokens: totals.cacheReadTokens,
    costMicroUsd: costMicroUsd(rates, totals),
  };
}

async function recordUsageOnly(
  job: BuildJobRow,
  usage: UsageTotals,
  rates: { inputUsdPerMTok: number; outputUsdPerMTok: number },
): Promise<void> {
  await db
    .update(buildJobs)
    .set(bookUsage(job, usage, rates))
    .where(and(eq(buildJobs.id, job.id), eq(buildJobs.status, "running")));
}

function asPlan(job: BuildJobRow): FilePlanGroup[] | undefined {
  return Array.isArray(job.plan) ? (job.plan as FilePlanGroup[]) : undefined;
}

// ---------------------------------------------------------------------------------------------
// Step 1: plan
// ---------------------------------------------------------------------------------------------

export async function planStep(jobId: string): Promise<StepOk<{ groups: number }> | StepFailure> {
  const job = await loadJob(jobId);
  if (job === undefined) return skippedResult("This job does not exist.");
  if (job.status === "running" && job.plan !== null) {
    return { ok: true, groups: job.groupsTotal }; // a retried step: planning already happened
  }
  if (job.status !== "pending") return skippedResult("This job is no longer pending.");

  const generator = getGenerator(job.target as BuildTarget);
  if (generator === undefined) return failure("generator_not_available", "Building this kind of project isn't available yet.");
  const spec = await loadSpec(job.specId);
  if (spec === undefined) return failure("spec_missing", "The build spec for this job could not be found.");

  let plan: FilePlanGroup[];
  let scaffold: Record<string, string>;
  try {
    plan = generator.plan(spec);
    scaffold = generator.scaffold(spec);
  } catch (error) {
    return failure("plan_failed", "The build plan could not be made.", failureDetail(error));
  }
  const planProblems = checkPlan(plan, Object.keys(scaffold));
  if (planProblems.length > 0) {
    return failure("plan_invalid", "The build plan was not valid.", planProblems.join("; ").slice(0, 300));
  }
  const scaffoldFiles = Object.entries(scaffold).map(([path, content]) => ({ path, content }));
  if (storable(scaffoldFiles).length !== scaffoldFiles.length) {
    return failure("plan_invalid", "A starter file of the build was not valid.");
  }

  const started = await db.transaction(async (tx: any) => {
    const moved: Array<{ id: string }> = await tx
      .update(buildJobs)
      .set({ status: "running", stage: "generating", plan, groupsTotal: plan.length, startedAt: new Date() })
      .where(and(eq(buildJobs.id, jobId), eq(buildJobs.status, "pending")))
      .returning({ id: buildJobs.id });
    if (moved.length === 0) return false;
    if (scaffoldFiles.length > 0) {
      await tx
        .insert(buildFiles)
        .values(
          scaffoldFiles.map((f) => ({
            jobId,
            path: f.path,
            content: f.content,
            bytes: Buffer.byteLength(f.content),
            groupKey: "scaffold",
          })),
        );
    }
    return true;
  });
  if (!started) return skippedResult("This job is no longer pending.");
  return { ok: true, groups: plan.length };
}

// ---------------------------------------------------------------------------------------------
// Step 2: one group of files
// ---------------------------------------------------------------------------------------------

export async function groupStep(jobId: string, index: number): Promise<StepOk | StepFailure> {
  const job = await loadJob(jobId);
  if (job === undefined || job.status !== "running") return skippedResult("This job is not running.");
  if (job.groupsDone > index) return { ok: true }; // a retried step: this group is already written
  if (job.groupsDone < index) return failure("group_out_of_order", "A build step ran out of order.");

  const plan = asPlan(job);
  const group = plan?.[index];
  if (group === undefined) return failure("plan_invalid", "The build plan is missing a step.");
  const generator = getGenerator(job.target as BuildTarget);
  if (generator === undefined) return failure("generator_not_available", "Building this kind of project isn't available yet.");
  const model = getRunnableModel(job.model);
  if (model === undefined) return failure("model_unavailable", "This AI engine isn't available yet.");
  const spec = await loadSpec(job.specId);
  if (spec === undefined) return failure("spec_missing", "The build spec for this job could not be found.");

  const all = await loadFiles(jobId);
  const wanted = new Set(group.contextPaths ?? []);
  const prompt = buildGroupPrompt(
    group,
    all.map((f) => f.path),
    all.filter((f) => wanted.has(f.path)),
  );
  const systemPrompt = generator.systemPrompt();
  const specJson = JSON.stringify(spec);
  const maxTokens = groupMaxTokens();

  const worst = worstCaseCallMicroUsd(model.rates, systemPrompt.length + specJson.length + prompt.length, maxTokens);
  if (wouldPassCap(job.costMicroUsd, worst, job.costCapMicroUsd)) {
    return failure("cost_cap_reached", "This build reached its spending limit and was stopped.");
  }

  let called: Awaited<ReturnType<typeof callGroup>>;
  try {
    called = await callGroup({
      apiModelId: model.apiModelId,
      systemPrompt,
      specJson,
      userContent: prompt,
      maxTokens,
      maxFiles: group.paths.length,
    });
  } catch (error) {
    if (error instanceof GroupCallError) await recordUsageOnly(job, error.usage, model.rates);
    const message = error instanceof HttpError ? error.message : "The AI engine failed to write the files.";
    const code = error instanceof HttpError ? error.code : "build_failed";
    return failure(code, message, failureDetail(error));
  }

  const { accepted } = acceptGroupFiles(group, called.files);
  const toStore = storable(accepted);

  const saved = await db.transaction(async (tx: any) => {
    const moved: Array<{ id: string }> = await tx
      .update(buildJobs)
      .set({ ...bookUsage(job, called.usage, model.rates), groupsDone: index + 1 })
      .where(and(eq(buildJobs.id, jobId), eq(buildJobs.status, "running"), eq(buildJobs.groupsDone, index)))
      .returning({ id: buildJobs.id });
    if (moved.length === 0) return false;
    for (const file of toStore) {
      await tx
        .insert(buildFiles)
        .values({ jobId, path: file.path, content: file.content, bytes: Buffer.byteLength(file.content), groupKey: group.key })
        .onConflictDoUpdate({
          target: [buildFiles.jobId, buildFiles.path],
          set: { content: file.content, bytes: Buffer.byteLength(file.content), groupKey: group.key },
        });
    }
    return true;
  });
  if (!saved) return skippedResult("This job changed while a step was running.");
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Step 3: validate, and repair
// ---------------------------------------------------------------------------------------------

async function problemsFor(job: BuildJobRow): Promise<{ files: GeneratedFile[]; problems: FileProblem[] }> {
  const files = await loadFiles(job.id);
  const plan = asPlan(job) ?? [];
  const generator = getGenerator(job.target as BuildTarget);
  const spec = await loadSpec(job.specId);
  const have = new Set(files.map((f) => f.path));
  const problems = [
    ...validateFileSet(files),
    ...(generator?.validate !== undefined && spec !== undefined ? generator.validate(files, spec) : []),
  ];
  for (const group of plan) {
    for (const path of group.paths) {
      if (!have.has(path))
        problems.push({ path, code: "missing_file", message: "This file was not written. Write it.", severity: "error" });
    }
  }
  return { files, problems };
}

export async function validateStep(jobId: string): Promise<StepOk<{ errors: number; canRepair: boolean; summary: string }> | StepFailure> {
  const job = await loadJob(jobId);
  if (job === undefined || job.status !== "running") return skippedResult("This job is not running.");
  await db
    .update(buildJobs)
    .set({ stage: "validating" })
    .where(and(eq(buildJobs.id, jobId), eq(buildJobs.status, "running")));
  const { problems } = await problemsFor(job);
  const errors = errorsOf(problems);
  const canRepair = errors.length > 0 && job.fixAttempts < job.maxFixAttempts && job.costMicroUsd < job.costCapMicroUsd;
  return { ok: true, errors: errors.length, canRepair, summary: describeProblems(errors.slice(0, 3)).slice(0, 280) };
}

export async function repairStep(jobId: string): Promise<StepOk | StepFailure> {
  const job = await loadJob(jobId);
  if (job === undefined || job.status !== "running") return skippedResult("This job is not running.");
  if (job.fixAttempts >= job.maxFixAttempts) return failure("validation_failed", "The generated files did not pass the checks.");

  const generator = getGenerator(job.target as BuildTarget);
  if (generator === undefined) return failure("generator_not_available", "Building this kind of project isn't available yet.");
  const model = getRunnableModel(job.model);
  if (model === undefined) return failure("model_unavailable", "This AI engine isn't available yet.");
  const spec = await loadSpec(job.specId);
  if (spec === undefined) return failure("spec_missing", "The build spec for this job could not be found.");

  const { files, problems } = await problemsFor(job);
  const errors = errorsOf(problems);
  const targets = [...new Set(errors.map((p) => p.path).filter((p) => p !== "" && isSafePath(p)))];
  if (targets.length === 0)
    return failure("validation_failed", "The generated files did not pass the checks.", describeProblems(errors).slice(0, 300));

  const byPath = new Map(files.map((f) => [f.path, f]));
  const current = targets.flatMap((p) => (byPath.has(p) ? [byPath.get(p) as GeneratedFile] : []));
  const prompt = buildRepairPrompt(errors, current, targets);
  const systemPrompt = generator.systemPrompt();
  const specJson = JSON.stringify(spec);
  const maxTokens = groupMaxTokens();

  const worst = worstCaseCallMicroUsd(model.rates, systemPrompt.length + specJson.length + prompt.length, maxTokens);
  if (wouldPassCap(job.costMicroUsd, worst, job.costCapMicroUsd)) {
    return failure("cost_cap_reached", "This build reached its spending limit and was stopped.");
  }
  await db
    .update(buildJobs)
    .set({ stage: "repairing" })
    .where(and(eq(buildJobs.id, jobId), eq(buildJobs.status, "running")));

  let called: Awaited<ReturnType<typeof callGroup>>;
  try {
    called = await callGroup({
      apiModelId: model.apiModelId,
      systemPrompt,
      specJson,
      userContent: prompt,
      maxTokens,
      maxFiles: targets.length,
    });
  } catch (error) {
    if (error instanceof GroupCallError) await recordUsageOnly(job, error.usage, model.rates);
    const message = error instanceof HttpError ? error.message : "The AI engine failed to repair the files.";
    const code = error instanceof HttpError ? error.code : "build_failed";
    return failure(code, message, failureDetail(error));
  }

  const { accepted } = acceptGroupFiles({ paths: targets }, called.files);
  const toStore = storable(accepted);
  const saved = await db.transaction(async (tx: any) => {
    const moved: Array<{ id: string }> = await tx
      .update(buildJobs)
      .set({ ...bookUsage(job, called.usage, model.rates), fixAttempts: job.fixAttempts + 1 })
      .where(and(eq(buildJobs.id, jobId), eq(buildJobs.status, "running"), eq(buildJobs.fixAttempts, job.fixAttempts)))
      .returning({ id: buildJobs.id });
    if (moved.length === 0) return false;
    for (const file of toStore) {
      await tx
        .insert(buildFiles)
        .values({ jobId, path: file.path, content: file.content, bytes: Buffer.byteLength(file.content), groupKey: "repair" })
        .onConflictDoUpdate({
          target: [buildFiles.jobId, buildFiles.path],
          set: { content: file.content, bytes: Buffer.byteLength(file.content), groupKey: "repair" },
        });
    }
    return true;
  });
  if (!saved) return skippedResult("This job changed while a step was running.");
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Finish and fail
// ---------------------------------------------------------------------------------------------

export async function finishStep(jobId: string): Promise<boolean> {
  const done = await db
    .update(buildJobs)
    .set({ status: "completed", stage: "done", completedAt: new Date() })
    .where(and(eq(buildJobs.id, jobId), eq(buildJobs.status, "running")))
    .returning({ id: buildJobs.id });
  return done.length > 0;
}

/**
 * Marks the job failed. Only a pending or running job moves, so a job that already finished or was
 * already failed (for example by failStaleBuildJobs) is never changed. Safe to retry.
 * This is the single place a refund will hook in when credits are charged (phase 17).
 */
export async function failBuildJob(jobId: string, code: string, message: string, detail: string | null): Promise<boolean> {
  const failed = await db
    .update(buildJobs)
    .set({
      status: "failed",
      stage: "failed",
      errorCode: code.slice(0, 60),
      errorMessage: message.slice(0, 500),
      errorDetail: detail === null ? null : detail.slice(0, 300),
      completedAt: new Date(),
    })
    .where(and(eq(buildJobs.id, jobId), inArray(buildJobs.status, ["pending", "running"])))
    .returning({ id: buildJobs.id });
  return failed.length > 0;
}

/** Fails this person's jobs that have been pending or running for too long (the job never finished). */
export async function failStaleBuildJobs(userId: string, now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - STALE_JOB_MS);
  const failed = await db
    .update(buildJobs)
    .set({
      status: "failed",
      stage: "failed",
      errorCode: "build_timed_out",
      errorMessage: "This build took too long and was stopped.",
      completedAt: now,
    })
    .where(and(eq(buildJobs.userId, userId), inArray(buildJobs.status, ["pending", "running"]), lt(buildJobs.createdAt, cutoff)))
    .returning({ id: buildJobs.id });
  return failed.length;
}
