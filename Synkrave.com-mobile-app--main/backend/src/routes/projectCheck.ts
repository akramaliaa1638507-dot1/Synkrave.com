import { and, eq } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { db, projects } from "../db";
import { assertEditableBlueprint } from "../lib/blueprint-edit";
import { checkBlueprintHealth } from "../lib/blueprint-health";
import { HttpError, asyncHandler } from "../lib/http";
import { getAuth, requireAuth } from "../middleware/auth";

/**
 * GET /api/projects/:projectId/check  (Phase 3 Bug Fixer, step A: the free health check)
 *
 * Success: { success, projectId, kind, revision, errors, warnings, total, truncated,
 *            issues: [{ id, code, severity, collection, itemId, message }] }
 *
 * - No AI, no credits, allowed on every plan. Only fixing (a later route) is paid.
 * - The project must be yours. A project that is not yours returns the same 404 as one that
 *   does not exist.
 * - Same gate as chat edits (assertEditableBlueprint): no blueprint -> 422 no_blueprint,
 *   legacy V1 -> 422 legacy_blueprint_not_editable, invalid saved data -> 422 blueprint_invalid.
 * - An archived project can still be checked. Fixing it is refused by the fix route.
 * - `revision` is the revision that was checked. A fix has to be applied against the same one.
 * - The AI's `fix` text is internal and never sent to the client.
 */

const projectIdSchema = z.uuid();

const router = Router();

router.get(
  "/projects/:projectId/check",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);

    const parsedId = projectIdSchema.safeParse(req.params["projectId"]);
    if (!parsedId.success) {
      throw new HttpError(404, "project_not_found", "Project not found.");
    }
    const projectId = parsedId.data;

    const [project] = await db
      .select({ latestBlueprint: projects.latestBlueprint })
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.userId, user.id)));
    if (project === undefined) {
      throw new HttpError(404, "project_not_found", "Project not found.");
    }

    const editable = assertEditableBlueprint(project.latestBlueprint);
    const report = checkBlueprintHealth(editable.data);

    res.status(200).json({
      success: true,
      projectId,
      kind: report.kind,
      revision: report.revision,
      errors: report.errors,
      warnings: report.warnings,
      total: report.total,
      truncated: report.truncated,
      issues: report.issues.map((issue) => ({
        id: issue.id,
        code: issue.code,
        severity: issue.severity,
        collection: issue.collection,
        itemId: issue.itemId,
        message: issue.message,
      })),
    });
  }),
);

export default router;
