import { and, desc, eq, isNull, lt, sql } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { db, generationHistory, projects } from "../db";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { getAuth, requireAuth } from "../middleware/auth";

/**
 * GET /api/projects/:projectId/edits?limit=50&before=<ISO time>
 *
 * The chat history of one project: every finished chat edit, oldest first within the page.
 *
 * Success: { success, edits: [{ id, instruction, summary, model, revision, createdAt }], hasMore }
 *
 * - An edit row is a generation_history row with a project_id and NO template_id. Rows made by
 *   /api/generate always have a template_id, so they never show up here.
 * - Only completed edits are listed. Failed ones were never applied and charged nothing.
 * - `summary` is null for edits saved before summaries were stored, and when the model gave none.
 * - `revision` is the revision the project reached with that edit (null for a no-op edit,
 *   which leaves the revision unchanged, and for rows without a stored blueprint).
 * - Paging: pass the oldest `createdAt` you already have as `before` to load older edits.
 *   `hasMore` says whether there are any.
 * - The blueprint body is never sent; the list stays small.
 * - A project that is not yours returns the same 404 as one that does not exist.
 */

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

const projectIdSchema = z.uuid();

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT),
  before: z.iso.datetime().optional(),
});

const router = Router();

router.get(
  "/projects/:projectId/edits",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);

    const parsedId = projectIdSchema.safeParse(req.params["projectId"]);
    if (!parsedId.success) {
      throw new HttpError(404, "project_not_found", "Project not found.");
    }
    const projectId = parsedId.data;
    const query = parseBody(querySchema, req.query);

    const [project] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.userId, user.id)));
    if (project === undefined) {
      throw new HttpError(404, "project_not_found", "Project not found.");
    }

    const conditions = [
      eq(generationHistory.projectId, projectId),
      eq(generationHistory.userId, user.id),
      isNull(generationHistory.templateId),
      eq(generationHistory.status, "completed"),
    ];
    if (query.before !== undefined) {
      conditions.push(lt(generationHistory.createdAt, new Date(query.before)));
    }

    // One extra row tells us whether older edits exist.
    const rows = await db
      .select({
        id: generationHistory.id,
        instruction: generationHistory.prompt,
        summary: generationHistory.editSummary,
        model: generationHistory.model,
        revision: sql<number | null>`(${generationHistory.blueprint} ->> 'revision')::int`,
        createdAt: generationHistory.createdAt,
      })
      .from(generationHistory)
      .where(and(...conditions))
      .orderBy(desc(generationHistory.createdAt))
      .limit(query.limit + 1);

    const hasMore = rows.length > query.limit;
    const page = rows.slice(0, query.limit).reverse();

    res.status(200).json({
      success: true,
      edits: page.map((row: any) => ({
        id: row.id,
        instruction: row.instruction,
        summary: row.summary,
        model: row.model,
        revision: row.revision === null ? null : Number(row.revision),
        createdAt: row.createdAt,
      })),
      hasMore,
    });
  }),
);

export default router;
