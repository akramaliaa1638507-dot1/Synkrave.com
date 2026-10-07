import { and, eq } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { db, projects } from "../db";
import { ExportBundleError } from "../lib/export-bundle";
import { buildProjectExport } from "../lib/export-project";
import { HttpError, asyncHandler } from "../lib/http";
import { bundleToZip } from "../lib/zip-writer";
import { getAuth, requireAuth } from "../middleware/auth";

/**
 * GET /api/projects/:projectId/export.zip  (Phase 3 Task 1: ZIP download)
 *
 * Streams the project's latest blueprint as a .zip (README, blueprint.json, synkrave.json,
 * .gitignore, plus the documentation files for its category, all inside one "<slug>/" folder).
 * The bundle comes from lib/export-project.ts, the same one the GitHub, Bitbucket and Deploy
 * steps will use later.
 *
 * Rules:
 *   - Signed in, and the project must belong to the caller (404 otherwise, never 403, so
 *     project ids of other people are not confirmed to exist).
 *   - Read-only: it costs no credits and changes nothing. Archived projects can be exported.
 *   - Works for every blueprint shape, including legacy v1 ones.
 *   - The response is never cached: it is private, per-user data.
 *
 * Errors: 404 project_not_found, 422 nothing_to_export, 413 export_too_large.
 */

const projectIdSchema = z.uuid();

const router = Router();

/** Maps the pure bundle builder's errors onto HTTP. Anything else is a bug and becomes a 500. */
function toHttpError(error: unknown): unknown {
  if (!(error instanceof ExportBundleError)) {
    return error;
  }
  switch (error.code) {
    case "invalid_blueprint":
      return new HttpError(422, "nothing_to_export", error.message);
    case "bundle_too_large":
      return new HttpError(413, "export_too_large", error.message);
    default:
      // invalid_path / duplicate_path mean our own file list is wrong, not that the caller erred.
      return new HttpError(500, "export_failed", "Couldn't build the export.");
  }
}

router.get(
  "/projects/:projectId/export.zip",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const parsed = projectIdSchema.safeParse(req.params["projectId"]);
    if (!parsed.success) {
      throw new HttpError(404, "project_not_found", "Project not found.");
    }

    const [project] = await db
      .select({ name: projects.name, latestBlueprint: projects.latestBlueprint })
      .from(projects)
      .where(and(eq(projects.id, parsed.data), eq(projects.userId, user.id)));
    if (project === undefined) {
      throw new HttpError(404, "project_not_found", "Project not found.");
    }

    let slug: string;
    let zip: Buffer;
    try {
      const bundle = buildProjectExport({ projectName: project.name, blueprint: project.latestBlueprint });
      slug = bundle.slug;
      zip = bundleToZip(bundle);
    } catch (error) {
      throw toHttpError(error);
    }

    res.status(200);
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${slug}.zip"`);
    res.setHeader("Content-Length", String(zip.length));
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.end(zip);
  }),
);

export default router;
