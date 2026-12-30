import { Router, type Request, type RequestHandler, type Response } from "express";
import { z } from "zod/v4";
import { BuildExportError, buildExportOf, type BuildExport } from "../codegen/build-export";
import { loadFileMap, loadJobFor, loadSpecOf } from "../codegen/edit-store";
import { isModeAAllowedFor, isModeAEnabled } from "../codegen/flags";
import type { BuildTarget } from "../codegen/spec-schema";
import type { BuildJobRow } from "../db/schema/build-jobs";
import { loadGitCredential } from "../lib/git-connections";
import { pushToGitHub } from "../lib/github-push";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { assertSecretBoxConfigured } from "../lib/secret-box";
import { deployPreviewToVercel, getDeploymentErrorLines, getVercelDeployment, vercelProjectName } from "../lib/vercel-api";
import { loadVercelCredential, markVercelConnectionUsed } from "../lib/vercel-connections";
import { createZip } from "../lib/zip-writer";
import { getAuth, requireAuth } from "../middleware/auth";
import { providerActionLimiter, providerStatusLimiter } from "../middleware/rateLimit";

/**
 * Mode A, phase 18: taking a finished build out of Synkrave. Three ways, all on the CURRENT files of the build
 * (so accepted chat fixes are included, undone ones are not):
 *
 *   GET  /api/build/jobs/:id/export.zip                           the project as a .zip
 *   POST /api/build/jobs/:id/export/github   { repo?, visibility? }   one commit in the person's own GitHub
 *   POST /api/build/jobs/:id/deploy/vercel                         a production deployment in the person's own Vercel
 *   GET  /api/build/jobs/:id/deploy/vercel/:deploymentId           poll it until ready
 *
 * Same gate as the other Mode A routes (off by default, 404 for everyone else). Needs the saved GitHub or
 * Vercel connection that already exists (routes/gitConnections.ts, routes/vercelConnections.ts).
 *
 * Secrets: nothing is ever asked for or sent through Synkrave. The response lists the environment variables
 * the project needs (read from its .env.example). The person sets them in their own Vercel project and
 * redeploys, and until they do, an agent or automation says plainly that it is not set up yet.
 *
 * Vercel: only web, agent and automation builds are deployable (they are Next.js projects). An Expo mobile
 * app is not. The deployment is a PRODUCTION deployment because Vercel runs cron jobs only on production.
 * A failed build is answered with fixed text that sends the person to the build log in their Vercel
 * dashboard (what Vercel says is never passed on).
 *
 * A re-export to GitHub adds one commit, or nothing when nothing changed. Files a fix DELETED stay in the
 * repository (the push never removes files, lib/github-push.ts). The export history table belongs to
 * blueprint projects (it points at the projects table), so builds are not written to it.
 */

const flagGate: RequestHandler = (_req, _res, next) => {
  if (isModeAEnabled()) next();
  else next("route");
};

const allowlistGate: RequestHandler = (req, _res, next) => {
  const { user } = getAuth(req);
  if (isModeAAllowedFor({ id: user.id, email: user.email })) next();
  else next("route");
};

const gate: RequestHandler[] = [flagGate, requireAuth, allowlistGate];

const jobParams = z.object({ id: z.uuid() });
const deployParams = z.object({ id: z.uuid(), deploymentId: z.string().min(1).max(100) });
const noBody = z.strictObject({});
const githubBody = z.strictObject({
  repo: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[A-Za-z0-9._-]+$/, "Use only letters, digits, dots, dashes and underscores.")
    .refine((name) => name !== "." && name !== ".." && !name.toLowerCase().endsWith(".git"), "That name isn't allowed.")
    .optional(),
  visibility: z.enum(["private", "public"]).default("private"),
});

const DEPLOYABLE: ReadonlySet<BuildTarget> = new Set<BuildTarget>(["web", "agent", "automation"]);

async function finishedJob(userId: string, jobId: string): Promise<BuildJobRow> {
  const job = await loadJobFor(userId, jobId);
  if (job === undefined) throw new HttpError(404, "not_found", "That build doesn't exist.");
  if (job.status !== "completed") throw new HttpError(409, "job_not_ready", "Only a finished build can be exported.");
  return job;
}

async function bundleOf(job: BuildJobRow): Promise<BuildExport> {
  const spec = await loadSpecOf(job.specId);
  if (spec === undefined) throw new HttpError(409, "spec_missing", "The build spec for this build could not be found.");
  const files = await loadFileMap(job.id);
  try {
    return buildExportOf({ jobId: job.id, target: job.target as BuildTarget, appName: spec.app_name, files });
  } catch (error) {
    if (error instanceof BuildExportError) {
      throw new HttpError(error.code === "export_too_large" ? 413 : 422, error.code, error.message);
    }
    throw error;
  }
}

function asBuildFailure(error: unknown): unknown {
  if (error instanceof HttpError && error.code === "vercel_deploy_failed") {
    return new HttpError(
      422,
      "vercel_build_failed",
      "The build failed on Vercel. Open the project in your Vercel dashboard and read the build log. You can then describe the problem to Synkrave to get it fixed.",
    );
  }
  return error;
}

const router = Router();

router.get(
  "/build/jobs/:id/export.zip",
  ...gate,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const { id } = parseBody(jobParams, req.params);
    const bundle = await bundleOf(await finishedJob(user.id, id));
    const zip = createZip(bundle.files, bundle.slug);
    res.status(200);
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${bundle.slug}.zip"`);
    res.setHeader("Content-Length", String(zip.length));
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.end(zip);
  }),
);

router.post(
  "/build/jobs/:id/export/github",
  ...gate,
  providerActionLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const { id } = parseBody(jobParams, req.params);
    assertSecretBoxConfigured();
    const input = parseBody(githubBody, req.body ?? {});
    const job = await finishedJob(user.id, id);

    const connection = await loadGitCredential(user.id, "github");
    if (connection === null) throw new HttpError(409, "github_not_connected", "Connect your GitHub account first.");

    const bundle = await bundleOf(job);
    const spec = await loadSpecOf(job.specId);
    const result = await pushToGitHub({
      token: connection.credential.token,
      repo: input.repo ?? bundle.slug,
      visibility: input.visibility,
      description: (spec?.summary ?? "").replace(/\s+/g, " ").trim(),
      files: bundle.files,
      message: "Export via Synkrave",
    });
    res.status(200).json({ success: true, result, envVars: bundle.envVars, warnings: bundle.warnings });
  }),
);

router.post(
  "/build/jobs/:id/deploy/vercel",
  ...gate,
  providerActionLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const { id } = parseBody(jobParams, req.params);
    assertSecretBoxConfigured();
    parseBody(noBody, req.body ?? {});
    const job = await finishedJob(user.id, id);
    // Checked before anything about Vercel, so a mobile app never gets as far as the token.
    if (!DEPLOYABLE.has(job.target as BuildTarget)) {
      throw new HttpError(
        422,
        "deploy_not_supported",
        "This kind of project can't be deployed to Vercel. Download it or push it to GitHub instead.",
      );
    }

    const connection = await loadVercelCredential(user.id);
    if (connection === null) throw new HttpError(409, "vercel_not_connected", "Connect your Vercel account first.");

    const bundle = await bundleOf(job);
    let result: Awaited<ReturnType<typeof deployPreviewToVercel>>;
    try {
      result = await deployPreviewToVercel({
        auth: connection.auth,
        projectName: vercelProjectName(bundle.slug, job.id),
        files: bundle.files,
        framework: "nextjs",
        source: "synkrave-build",
        target: "production",
      });
    } catch (error) {
      throw asBuildFailure(error);
    }
    await markVercelConnectionUsed(user.id);
    res.status(200).json({ success: true, result, envVars: bundle.envVars, warnings: bundle.warnings });
  }),
);

router.get(
  "/build/jobs/:id/deploy/vercel/:deploymentId",
  ...gate,
  providerStatusLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const { id, deploymentId } = parseBody(deployParams, req.params);
    assertSecretBoxConfigured();
    await finishedJob(user.id, id);
    const connection = await loadVercelCredential(user.id);
    if (connection === null) throw new HttpError(409, "vercel_not_connected", "Connect your Vercel account first.");
    try {
      const result = await getVercelDeployment(connection.auth, deploymentId);
      res.status(200).json({ success: true, result });
    } catch (error) {
      throw asBuildFailure(error);
    }
  }),
);

router.get(
  "/build/jobs/:id/deploy/vercel/:deploymentId/errors",
  ...gate,
  providerStatusLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const { id, deploymentId } = parseBody(deployParams, req.params);
    assertSecretBoxConfigured();
    await finishedJob(user.id, id);
    const connection = await loadVercelCredential(user.id);
    if (connection === null) throw new HttpError(409, "vercel_not_connected", "Connect your Vercel account first.");
    res.status(200).json({ success: true, lines: await getDeploymentErrorLines(connection.auth, deploymentId) });
  }),
);

export default router;
