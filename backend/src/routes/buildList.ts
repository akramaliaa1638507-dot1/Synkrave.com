import { desc, eq } from "drizzle-orm";
import { Router, type Request, type RequestHandler, type Response } from "express";
import { isModeAAllowedFor, isModeAEnabled } from "../codegen/flags";
import { buildJobs } from "../db/schema/build-jobs";
import { buildSpecs } from "../db/schema/build-specs";
import { db } from "../db";
import { asyncHandler } from "../lib/http";
import { getAuth, requireAuth } from "../middleware/auth";
import { generateStatusLimiter } from "../middleware/rateLimit";

/**
 * Mode A, phase 20 (screens): the person's own builds, newest first, so "My projects" can list them next to
 * blueprints.
 *
 *   GET /api/build/builds        (at most 50)
 *
 * Only what a list row needs: id, kind of project, status, name, dates. No files, no costs. The name comes
 * from the build spec (app_name). Same gate as the other Mode A routes (off by default, 404 for everyone else).
 * The path is /build/builds, not /build/jobs, so it can never be mistaken for GET /build/jobs/:id.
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

const MAX_ROWS = 50;

const router = Router();

router.get(
  "/build/builds",
  flagGate,
  requireAuth,
  allowlistGate,
  generateStatusLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const rows: Array<{ id: string; target: string; status: string; createdAt: Date; completedAt: Date | null; spec: unknown }> = await db
      .select({
        id: buildJobs.id,
        target: buildJobs.target,
        status: buildJobs.status,
        createdAt: buildJobs.createdAt,
        completedAt: buildJobs.completedAt,
        spec: buildSpecs.spec,
      })
      .from(buildJobs)
      .leftJoin(buildSpecs, eq(buildSpecs.id, buildJobs.specId))
      .where(eq(buildJobs.userId, user.id))
      .orderBy(desc(buildJobs.createdAt))
      .limit(MAX_ROWS);

    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      success: true,
      builds: rows.map((row) => {
        const name = (row.spec as { app_name?: unknown } | null)?.app_name;
        return {
          id: row.id,
          target: row.target,
          status: row.status,
          name: typeof name === "string" && name.trim() !== "" ? name : "Untitled build",
          createdAt: row.createdAt,
          completedAt: row.completedAt,
        };
      }),
    });
  }),
);

export default router;
