import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { db, generationHistory, projects } from "../db";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { getAuth, requireAuth } from "../middleware/auth";

/**
 * Projects: the saved, editable copy of a blueprint.
 *
 *   POST  /api/projects              { generationId, name? }  -> creates a project from a completed run
 *   GET   /api/projects?status=      active (default) | archived -> newest first, no blueprint bodies
 *   GET   /api/projects/:projectId                            -> the project and its latest blueprint
 *   PATCH /api/projects/:projectId   { name?, status? }       -> rename, archive or restore
 *
 * A project starts as a copy of a generation's blueprint. After that, chat edits
 * (routes/projectEdit.ts) change projects.latest_blueprint only; the original generation row
 * is never rewritten. Creating a project is allowed on every tier. Editing is the paid part.
 *
 * One generation maps to at most one project. Asking twice returns the same project (200)
 * instead of a duplicate (201 means newly created).
 */

const DEFAULT_PROJECT_NAME = "Untitled project";
const MAX_NAME_CHARS = 120;

const createSchema = z.strictObject({
  generationId: z.uuid(),
  name: z.string().trim().min(1).max(MAX_NAME_CHARS).optional(),
});

const idSchema = z.uuid();

const listQuerySchema = z.object({
  status: z.enum(["active", "archived"]).optional(),
});

const updateSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(MAX_NAME_CHARS).optional(),
    status: z.enum(["active", "archived"]).optional(),
  })
  .refine((value) => value.name !== undefined || value.status !== undefined, {
    message: "Nothing to change.",
  });

/** A list is a menu, not a library. Newest 100 is plenty until someone asks for paging. */
const LIST_LIMIT = 100;

class AlreadyLinked extends Error {}

function publicProject(row: {
  id: string;
  name: string;
  description: string | null;
  status: string;
  latestBlueprint: unknown;
  createdAt: Date;
  updatedAt: Date;
}) {
  const blueprint = row.latestBlueprint as { kind?: unknown; revision?: unknown } | null;
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    status: row.status,
    kind: typeof blueprint?.kind === "string" ? blueprint.kind : null,
    // Legacy V1 blueprints carry no revision. The app should treat null as "not editable".
    revision: typeof blueprint?.revision === "number" ? blueprint.revision : null,
    blueprint: row.latestBlueprint,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

const projectColumns = {
  id: projects.id,
  name: projects.name,
  description: projects.description,
  status: projects.status,
  latestBlueprint: projects.latestBlueprint,
  createdAt: projects.createdAt,
  updatedAt: projects.updatedAt,
} as const;

const router = Router();

router.post(
  "/projects",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const input = parseBody(createSchema, req.body);

    const [generation] = await db
      .select({
        id: generationHistory.id,
        status: generationHistory.status,
        blueprint: generationHistory.blueprint,
        projectId: generationHistory.projectId,
      })
      .from(generationHistory)
      .where(and(eq(generationHistory.id, input.generationId), eq(generationHistory.userId, user.id)));

    if (generation === undefined) {
      throw new HttpError(404, "generation_not_found", "That blueprint run doesn't exist.");
    }
    if (generation.status !== "completed" || generation.blueprint === null) {
      throw new HttpError(409, "generation_not_ready", "That blueprint run didn't finish, so it can't be saved as a project.");
    }

    const existing = async () => {
      if (generation.projectId === null) {
        return undefined;
      }
      const [row] = await db
        .select(projectColumns)
        .from(projects)
        .where(and(eq(projects.id, generation.projectId), eq(projects.userId, user.id)));
      return row;
    };

    const already = await existing();
    if (already !== undefined) {
      res.status(200).json({ success: true, created: false, project: publicProject(already) });
      return;
    }

    const blueprintName = (generation.blueprint as { app_name?: unknown }).app_name;
    const name =
      input.name ??
      (typeof blueprintName === "string" && blueprintName.trim().length > 0
        ? blueprintName.trim().slice(0, MAX_NAME_CHARS)
        : DEFAULT_PROJECT_NAME);

    try {
      const created = await db.transaction(async (tx: any) => {
        const [project] = await tx
          .insert(projects)
          .values({ userId: user.id, name, latestBlueprint: generation.blueprint })
          .returning(projectColumns);
        if (project === undefined) {
          throw new HttpError(500, "internal_error", "Could not create the project.");
        }

        // Claim the generation. If a parallel request already did, roll this insert back.
        const claimed = await tx
          .update(generationHistory)
          .set({ projectId: project.id })
          .where(and(eq(generationHistory.id, generation.id), isNull(generationHistory.projectId)))
          .returning({ id: generationHistory.id });
        if (claimed.length === 0) {
          throw new AlreadyLinked();
        }
        return project;
      });

      res.status(201).json({ success: true, created: true, project: publicProject(created) });
    } catch (error) {
      if (error instanceof AlreadyLinked) {
        const [fresh] = await db
          .select({ projectId: generationHistory.projectId })
          .from(generationHistory)
          .where(eq(generationHistory.id, generation.id));
        if (fresh?.projectId) {
          const [row] = await db
            .select(projectColumns)
            .from(projects)
            .where(and(eq(projects.id, fresh.projectId), eq(projects.userId, user.id)));
          if (row !== undefined) {
            res.status(200).json({ success: true, created: false, project: publicProject(row) });
            return;
          }
        }
        throw new HttpError(409, "project_conflict", "Couldn't save that project. Try again.");
      }
      throw error;
    }
  }),
);

router.get(
  "/projects",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const query = parseBody(listQuerySchema, req.query);

    const rows = await db
      .select({
        id: projects.id,
        name: projects.name,
        status: projects.status,
        kind: sql<string | null>`${projects.latestBlueprint} ->> 'kind'`,
        revision: sql<number | null>`(${projects.latestBlueprint} ->> 'revision')::int`,
        createdAt: projects.createdAt,
        updatedAt: projects.updatedAt,
      })
      .from(projects)
      .where(and(eq(projects.userId, user.id), eq(projects.status, query.status ?? "active")))
      .orderBy(desc(projects.updatedAt))
      .limit(LIST_LIMIT);

    res.status(200).json({
      success: true,
      projects: rows.map((row: any) => ({ ...row, revision: row.revision === null ? null : Number(row.revision) })),
    });
  }),
);

router.get(
  "/projects/:projectId",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const parsed = idSchema.safeParse(req.params["projectId"]);
    if (!parsed.success) {
      throw new HttpError(404, "project_not_found", "Project not found.");
    }

    const [row] = await db
      .select(projectColumns)
      .from(projects)
      .where(and(eq(projects.id, parsed.data), eq(projects.userId, user.id)));
    if (row === undefined) {
      throw new HttpError(404, "project_not_found", "Project not found.");
    }
    res.status(200).json({ success: true, project: publicProject(row) });
  }),
);

router.patch(
  "/projects/:projectId",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const parsed = idSchema.safeParse(req.params["projectId"]);
    if (!parsed.success) {
      throw new HttpError(404, "project_not_found", "Project not found.");
    }
    const input = parseBody(updateSchema, req.body);

    const [row] = await db
      .update(projects)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      })
      .where(and(eq(projects.id, parsed.data), eq(projects.userId, user.id)))
      .returning(projectColumns);
    if (row === undefined) {
      throw new HttpError(404, "project_not_found", "Project not found.");
    }
    res.status(200).json({ success: true, project: publicProject(row) });
  }),
);

export default router;
