import { and, eq } from "drizzle-orm";
import { Router, type Request, type RequestHandler, type Response } from "express";
import { z } from "zod/v4";
import { BUILD_REQUESTED } from "../codegen/build-inngest";
import { getGenerator } from "../codegen/generator";
import { registerBuiltinGenerators } from "../codegen/generators";
import { resolveBuildModel } from "../codegen/models";
import { canAfford, ceilingFor, pricingFor, reconcileCharges, reserveCredits, settleBuildCharge } from "../codegen/charge-store";
import { isChargingEnabled } from "../codegen/charging-flag";
import { createBuildJob, failBuildJob, failStaleBuildJobs } from "../codegen/pipeline";
import { BuildSpecError, generateBuildSpec } from "../codegen/spec-generate";
import { decideMode } from "../codegen/mode-routing";
import { isModeAAllowedFor, isModeAEnabled } from "../codegen/flags";
import { cleanPromptText } from "../codegen/guard";
import { buildSpecLimiter, buildStartLimiter, dailySpendGate, pauseGate } from "../codegen/guard-gates";
import { capabilityReport } from "../codegen/capabilities";
import { jobCostCapMicroUsd } from "../codegen/limits";
import { buildTargetsForKind, BLUEPRINT_KINDS, BUILD_TARGETS, type BuildSpecKind, type BuildTarget } from "../codegen/spec-schema";
import { getBuildSpecForUser, saveBuildSpec } from "../codegen/spec-store";
import { defaultModelFor, getRunnableModel } from "../config/models";
import { buildFiles, buildJobs } from "../db/schema/build-jobs";
import { db } from "../db";
import { detectKind, MIN_DETECT_CHARS } from "../lib/detect-kind";
import { failureDetail } from "../lib/failure-detail";
import { HttpError, asyncHandler, isUniqueViolation, parseBody } from "../lib/http";
import { inngest } from "../lib/inngest/client";
import { reportModeA } from "../lib/mode-a-alerts";
import { InsufficientTokensError } from "../lib/tokenWallet";
import { getAuth, requireAuth } from "../middleware/auth";
import { generateLimiter, generateStatusLimiter } from "../middleware/rateLimit";

/**
 * Mode A, phase 9: the short build spec and the Mode A or Mode B decision. Nothing here builds code yet.
 *
 *   POST /api/build/route     { prompt, mode? }              -> which mode, which kind, which targets (free, no AI)
 *   POST /api/build/spec      { prompt, kind?, model? }      -> makes and saves the short build spec (one AI call)
 *   GET  /api/build/spec/:id                                 -> one of your own specs
 *   POST /api/build/start     { specId, target? }            -> queues a code generation job (phase 10), answers 202
 *   GET  /api/build/jobs/:id                                 -> status, progress, files written, tokens and cost so far
 *   GET  /api/build/jobs/:id/file?path=...                   -> the content of one generated file (phase 11)
 *
 * Switched off by default (codegen/flags.ts). When Mode A is off, or the person is not on the
 * allowlist, every path answers exactly like a path that does not exist (404), including for
 * people who are not signed in. The existing /api/generate routes are not touched.
 *
 * Credits are charged only when MODE_A_CHARGING is on (phase 19, part 2; off by default). Until then only
 * allowlisted accounts can call it, and the tokens of every call
 * are saved (build_specs, build_jobs). Every job has a spending cap (codegen/limits.ts). Pricing comes in phase 17.
 * /api/build/start answers 501 until a generator is registered for the target (phases 11 to 14).
 */

/**
 * Longest description Mode A accepts. Mode A descriptions can come from dictation or from text read
 * out of photos, so they run longer than the 1,000 characters of Mode B. 4,000 matches the CHECK
 * on build_specs.prompt. A proposal for open decision 7: the owner can lower it.
 */
export const MAX_BUILD_PROMPT_CHARS = 4000;

/** Pretends the route does not exist. Express then falls through to the normal 404 handler. */
const flagGate: RequestHandler = (_req, _res, next) => {
  if (isModeAEnabled()) {
    next();
  } else {
    next("route");
  }
};

const allowlistGate: RequestHandler = (req, _res, next) => {
  const { user } = getAuth(req);
  if (isModeAAllowedFor({ id: user.id, email: user.email })) {
    next();
  } else {
    next("route");
  }
};

const gate: RequestHandler[] = [flagGate, requireAuth, allowlistGate];

const routeSchema = z.strictObject({
  prompt: z.string().max(MAX_BUILD_PROMPT_CHARS),
  mode: z.enum(["build", "blueprint"]).optional(),
});

const specSchema = z.strictObject({
  prompt: z.string().trim().min(MIN_DETECT_CHARS).max(MAX_BUILD_PROMPT_CHARS),
  kind: z.enum(BLUEPRINT_KINDS).optional(),
  model: z.string().min(1).max(100).optional(),
});

const idParamSchema = z.object({ id: z.uuid() });

registerBuiltinGenerators();

/** The most this build may spend: the cap of the model it will really run on, not of the dearest one. */
async function startWorstCaseMicroUsd(req: Request): Promise<number> {
  const { user } = getAuth(req);
  const specId = z.uuid().safeParse(req.body?.specId);
  const spec = specId.success ? await getBuildSpecForUser(user.id, specId.data) : undefined;
  const model = spec === undefined ? undefined : resolveBuildModel(process.env, { modelId: spec.model, tier: user.tier });
  return jobCostCapMicroUsd(process.env, model?.id);
}

/** Fails builds that never finished, and alerts when it finds any (phase 21): a stuck build means something broke. */
async function failStuckJobsAndReport(userId: string): Promise<void> {
  const stuck = await failStaleBuildJobs(userId);
  if (stuck > 0) await reportModeA("build_stuck", { count: stuck }, "error");
}

const router = Router();

router.post(
  "/build/route",
  ...gate,
  generateStatusLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const input = parseBody(routeSchema, req.body);
    const decision = decideMode({ requestedMode: input.mode, kind: detectKind(input.prompt) });
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, ...decision });
  }),
);

router.post(
  "/build/spec",
  ...gate,
  pauseGate,
  buildSpecLimiter,
  generateLimiter,
  dailySpendGate(() => 0),
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const parsed = parseBody(specSchema, req.body);
    // Phase 21: invisible characters can hide instructions from a human reader, so they never reach the model.
    const input = { ...parsed, prompt: cleanPromptText(parsed.prompt) };
    if (input.prompt.length < MIN_DETECT_CHARS) {
      throw new HttpError(400, "prompt_too_short", "Describe what you want to build in a few more words.");
    }

    const kind: BuildSpecKind | null = input.kind ?? detectKind(input.prompt);
    if (kind === null) {
      throw new HttpError(422, "kind_unclear", "Say whether this is a website, a mobile app, an AI agent or an automation.");
    }

    const runnableModel = getRunnableModel(input.model ?? defaultModelFor(user.tier));
    if (runnableModel === undefined) {
      throw new HttpError(403, "model_unavailable", "This AI engine isn't available yet. Pick a different one.");
    }

    // Planning an app is a paid AI call, so it needs credits too. Free accounts make blueprints only.
    if (!(await canAfford(user.id, 1))) {
      throw new HttpError(402, "insufficient_credits", "Building apps is on paid plans. You can still create a free blueprint.");
    }

    let generated: Awaited<ReturnType<typeof generateBuildSpec>>;
    try {
      generated = await generateBuildSpec(runnableModel.apiModelId, input.prompt, kind);
    } catch (error) {
      // A failed attempt is saved too, with the tokens it used, so no paid call goes unrecorded.
      try {
        await saveBuildSpec({
          userId: user.id,
          kind,
          prompt: input.prompt,
          model: runnableModel.id,
          inputTokens: error instanceof BuildSpecError ? error.inputTokens : 0,
          outputTokens: error instanceof BuildSpecError ? error.outputTokens : 0,
          errorDetail: failureDetail(error),
        });
      } catch (saveError) {
        console.error("[build-spec] could not save the failed attempt", saveError);
      }
      throw error;
    }

    const row = await saveBuildSpec({
      userId: user.id,
      kind,
      prompt: input.prompt,
      model: runnableModel.id,
      inputTokens: generated.inputTokens,
      outputTokens: generated.outputTokens,
      spec: generated.spec,
    });

    res.setHeader("Cache-Control", "no-store");
    res.json({
      success: true,
      id: row.id,
      kind,
      targets: buildTargetsForKind(kind),
      spec: generated.spec,
      capabilities: capabilityReport(generated.spec),
    });
  }),
);

router.get(
  "/build/spec/:id",
  ...gate,
  generateStatusLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const { id } = parseBody(idParamSchema, req.params);
    const row = await getBuildSpecForUser(user.id, id);
    if (row === undefined) {
      throw new HttpError(404, "not_found", "That spec doesn't exist.");
    }
    const kind = row.kind as BuildSpecKind;
    res.setHeader("Cache-Control", "no-store");
    res.json({
      success: true,
      id: row.id,
      kind,
      status: row.status,
      targets: buildTargetsForKind(kind),
      spec: row.spec,
      createdAt: row.createdAt,
    });
  }),
);

const startSchema = z.strictObject({
  specId: z.uuid(),
  target: z.enum(BUILD_TARGETS).optional(),
});

router.post(
  "/build/start",
  ...gate,
  pauseGate,
  buildStartLimiter,
  generateLimiter,
  dailySpendGate(startWorstCaseMicroUsd),
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const input = parseBody(startSchema, req.body);

    const specRow = await getBuildSpecForUser(user.id, input.specId);
    if (specRow === undefined || specRow.status !== "ready") {
      throw new HttpError(404, "spec_not_found", "That spec doesn't exist or isn't ready.");
    }
    const kind = specRow.kind as BuildSpecKind;
    const targets = buildTargetsForKind(kind);
    const target: BuildTarget | undefined = input.target ?? targets[0];
    if (target === undefined || !targets.includes(target)) {
      throw new HttpError(400, "target_not_allowed", `This spec can build: ${targets.join(", ")}.`);
    }
    if (getGenerator(target) === undefined) {
      throw new HttpError(501, "generator_not_available", "Building this kind of project isn't available yet.");
    }
    const model = resolveBuildModel(process.env, { modelId: specRow.model, tier: user.tier });
    if (model === undefined) {
      throw new HttpError(503, "model_unavailable", "The AI engine for builds isn't available right now.");
    }

    await failStuckJobsAndReport(user.id);

    // Charging (phase 19, part 2). Off unless MODE_A_CHARGING is on: then nothing below this block runs.
    const charging = isChargingEnabled();
    if (charging) {
      const ceiling = ceilingFor("build", pricingFor(user.tier), model.id);
      await reconcileCharges(user.id);
      if (!(await canAfford(user.id, ceiling))) {
        throw new HttpError(
          402,
          "insufficient_credits",
          `A build needs up to ${ceiling} credits free before it can start. You don't have enough.`,
        );
      }
    }

    let jobId: string;
    try {
      const job = await createBuildJob({ userId: user.id, specId: specRow.id, target, model: model.id });
      jobId = job.id;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new HttpError(409, "build_in_progress", "A build is already running. Wait for it to finish.");
      }
      throw error;
    }

    if (charging) {
      const pricing = pricingFor(user.tier);
      const ceiling = ceilingFor("build", pricing, model.id);
      try {
        await reserveCredits({ userId: user.id, jobId, kind: "build", credits: ceiling, pricing });
      } catch (error) {
        if (error instanceof InsufficientTokensError) {
          await failBuildJob(jobId, "insufficient_credits", "Not enough credits to start this build.", null);
          throw new HttpError(
            402,
            "insufficient_credits",
            `A build needs up to ${ceiling} credits free before it can start. You don't have enough.`,
          );
        }
        console.error("[build/start] could not reserve credits", error);
        await failBuildJob(jobId, "charge_failed", "Could not reserve credits for this build.", failureDetail(error));
        throw new HttpError(503, "charge_unavailable", "Couldn't start the build. Try again in a moment.");
      }
    }

    try {
      // Same id twice means one run: Inngest drops the duplicate event.
      await inngest.send({ id: jobId, name: BUILD_REQUESTED, data: { jobId } });
    } catch (error) {
      console.error("[build/start] could not queue the job", error);
      await failBuildJob(jobId, "build_queue_unavailable", "Could not queue the build.", failureDetail(error));
      // Gives back any reserved credits at once. If this fails, reconcileCharges does it on the next request.
      await settleBuildCharge(jobId).catch((settleError: unknown) => console.error("[build/start] could not refund", settleError));
      throw new HttpError(503, "build_queue_unavailable", "Couldn't start the build. Try again in a moment.");
    }

    res.setHeader("Cache-Control", "no-store");
    res.status(202).json({ success: true, jobId, status: "pending", target, pollAfterMs: 3000 });
  }),
);

router.get(
  "/build/jobs/:id",
  ...gate,
  generateStatusLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const { id } = parseBody(idParamSchema, req.params);

    // A job stuck as pending or running (it never finished) is failed after a while, so the person polling gets a final answer.
    await failStuckJobsAndReport(user.id);
    // Settles any credit charge of an ended build that was not settled at the time. Harmless when charging was never on.
    await reconcileCharges(user.id);

    const [job] = await db.select().from(buildJobs).where(eq(buildJobs.id, id)).limit(1);
    if (job === undefined || job.userId !== user.id) {
      throw new HttpError(404, "not_found", "That build doesn't exist.");
    }
    // `db` is typed as any (a lazy Proxy, src/db/client.ts), so the row type is written out here.
    const files: Array<{ path: string; bytes: number; groupKey: string }> = await db
      .select({ path: buildFiles.path, bytes: buildFiles.bytes, groupKey: buildFiles.groupKey })
      .from(buildFiles)
      .where(eq(buildFiles.jobId, job.id));

    res.setHeader("Cache-Control", "no-store");
    res.json({
      success: job.status !== "failed",
      id: job.id,
      specId: job.specId,
      target: job.target,
      status: job.status,
      stage: job.stage,
      groupsDone: job.groupsDone,
      groupsTotal: job.groupsTotal,
      fixAttempts: job.fixAttempts,
      tokens: { input: job.inputTokens, output: job.outputTokens, cacheWrite: job.cacheWriteTokens, cacheRead: job.cacheReadTokens },
      // An upper bound in US dollars (codegen/job-cost.ts). Shown to allowlisted testers only for now.
      costUsdUpperBound: job.costMicroUsd / 1_000_000,
      costCapUsd: job.costCapMicroUsd / 1_000_000,
      files: files.sort((a, b) => a.path.localeCompare(b.path)),
      ...(job.status === "failed" ? { error: { code: job.errorCode, message: job.errorMessage } } : {}),
      createdAt: job.createdAt,
      completedAt: job.completedAt,
    });
  }),
);

const fileQuerySchema = z.object({ path: z.string().min(1).max(200) });

router.get(
  "/build/jobs/:id/file",
  ...gate,
  generateStatusLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const { id } = parseBody(idParamSchema, req.params);
    const { path } = parseBody(fileQuerySchema, req.query);

    const [job] = await db.select({ id: buildJobs.id, userId: buildJobs.userId }).from(buildJobs).where(eq(buildJobs.id, id)).limit(1);
    if (job === undefined || job.userId !== user.id) {
      throw new HttpError(404, "not_found", "That build doesn't exist.");
    }
    const [file] = await db
      .select({ path: buildFiles.path, content: buildFiles.content, bytes: buildFiles.bytes })
      .from(buildFiles)
      .where(and(eq(buildFiles.jobId, job.id), eq(buildFiles.path, path)))
      .limit(1);
    if (file === undefined) {
      throw new HttpError(404, "file_not_found", "That file doesn't exist in this build.");
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, path: file.path, bytes: file.bytes, content: file.content });
  }),
);

export default router;
