import { and, eq } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { db, projects } from "../db";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { buildPreviewSite, previewErrorToHttp, supportsPreview } from "../lib/preview-site";
import { assertSecretBoxConfigured } from "../lib/secret-box";
import { deployPreviewToVercel, getVercelDeployment, vercelProjectName } from "../lib/vercel-api";
import { loadVercelCredential, markVercelConnectionUsed } from "../lib/vercel-connections";
import { getAuth, requireAuth } from "../middleware/auth";
import { providerActionLimiter, providerStatusLimiter } from "../middleware/rateLimit";

/**
 * Deploys a website project's preview to the signed-in person's own Vercel account.
 *
 *   POST /api/projects/:projectId/deploy/vercel
 *        -> { success: true, result: { deploymentId, url, state, ready, projectName } }
 *   GET  /api/projects/:projectId/deploy/vercel/:deploymentId
 *        -> { success: true, result: { deploymentId, url, state, ready } }
 *
 * The POST builds a static preview from the project's latest blueprint (lib/preview-site.ts)
 * and creates one deployment (lib/vercel-api.ts). It waits a few seconds for a fast build and
 * otherwise returns early, so the app should poll the GET every 2 seconds until `ready` is true
 * (state "error" or "canceled" comes back as a 422 instead). Needs a saved Vercel connection
 * (routes/vercel-connections.ts).
 *
 * Only website blueprints get a preview. Automation, agent and legacy projects are refused
 * with 422 preview_not_supported, and that check runs before anything else about Vercel.
 *
 * Every deploy goes to a Vercel project named synkrave-<project-slug>-<id>, so deploying the
 * same Synkrave project again updates the same Vercel project and never touches the person's
 * other Vercel projects.
 *
 * Both routes only work on projects the person owns. Anything else is a 404.
 *
 * Errors: 404 project_not_found / deployment_not_found, 409 vercel_not_connected /
 * vercel_token_rejected / vercel_connection_unreadable, 413 preview_too_large,
 * 422 preview_not_supported / nothing_to_preview / vercel_permission_denied / vercel_plan_limit /
 * vercel_deploy_rejected / vercel_deploy_failed, 429 vercel_rate_limited,
 * 502 vercel_unreachable, 503 git_connections_unavailable.
 */

const projectIdSchema = z.uuid();
const noBodySchema = z.strictObject({});

const router = Router();

function readProjectId(req: Request): string {
  const parsed = projectIdSchema.safeParse(req.params["projectId"]);
  if (!parsed.success) {
    throw new HttpError(404, "project_not_found", "Project not found.");
  }
  return parsed.data;
}

router.post(
  "/projects/:projectId/deploy/vercel",
  requireAuth,
  providerActionLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const projectId = readProjectId(req);

    assertSecretBoxConfigured();
    parseBody(noBodySchema, req.body ?? {});

    const [project] = await db
      .select({ name: projects.name, latestBlueprint: projects.latestBlueprint })
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.userId, user.id)));
    if (project === undefined) {
      throw new HttpError(404, "project_not_found", "Project not found.");
    }

    // The business rule lives here first so a non-website project never gets as far as Vercel.
    if (!supportsPreview(project.latestBlueprint)) {
      throw new HttpError(422, "preview_not_supported", "Only website projects can be deployed as a preview.");
    }

    const connection = await loadVercelCredential(user.id);
    if (connection === null) {
      throw new HttpError(409, "vercel_not_connected", "Connect your Vercel account first.");
    }

    let site: ReturnType<typeof buildPreviewSite>;
    try {
      site = buildPreviewSite({ projectName: project.name, blueprint: project.latestBlueprint });
    } catch (error) {
      throw previewErrorToHttp(error);
    }

    const result = await deployPreviewToVercel({
      auth: connection.auth,
      projectName: vercelProjectName(site.slug, projectId),
      files: site.files,
    });

    await markVercelConnectionUsed(user.id);
    res.status(200).json({ success: true, result });
  }),
);

router.get(
  "/projects/:projectId/deploy/vercel/:deploymentId",
  requireAuth,
  providerStatusLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const projectId = readProjectId(req);

    assertSecretBoxConfigured();

    const [project] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.userId, user.id)));
    if (project === undefined) {
      throw new HttpError(404, "project_not_found", "Project not found.");
    }

    const connection = await loadVercelCredential(user.id);
    if (connection === null) {
      throw new HttpError(409, "vercel_not_connected", "Connect your Vercel account first.");
    }

    const result = await getVercelDeployment(connection.auth, String(req.params["deploymentId"] ?? ""));
    res.status(200).json({ success: true, result });
  }),
);

export default router;
