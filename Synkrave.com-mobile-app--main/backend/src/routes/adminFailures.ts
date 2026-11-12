import { and, desc, eq, gt, lt, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod/v4";
import { db, generationHistory, users } from "../db";
import { asyncHandler } from "../lib/http";

/**
 * Admin view of failed generations. Mounted behind requireRole("admin") in src/routes/index.ts
 * (the "/admin" prefix is protected there, so this file adds no auth of its own).
 *
 *   GET /admin/failures?limit=&cursor=  -> newest failed runs first, each with the real reason
 *                                          saved in generation_history.error_detail
 *
 * error_detail is admin-only: it is written by src/lib/failure-detail.ts and never sent to the
 * normal app routes. Runs that failed before the column existed have errorDetail = null.
 * The response also carries the number of failures in the last 24 hours and last 7 days.
 */

const router = Router();

const LIMIT_DEFAULT = 20;
const LIMIT_MAX = 50;

const listFailuresQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(LIMIT_MAX).optional(),
  cursor: z.string().datetime({ offset: true }).optional(),
});

router.get(
  "/failures",
  asyncHandler(async (req, res) => {
    const input = listFailuresQuerySchema.parse(req.query);
    const limit = input.limit ?? LIMIT_DEFAULT;

    const conditions = [eq(generationHistory.status, "failed")];
    if (input.cursor) {
      conditions.push(lt(generationHistory.createdAt, new Date(input.cursor)));
    }

    const [rows, countRows] = await Promise.all([
      // userEmail is null when the user has since deleted their account.
      db
        .select({
          id: generationHistory.id,
          createdAt: generationHistory.createdAt,
          userEmail: users.email,
          tier: generationHistory.tierAtGeneration,
          templateId: generationHistory.templateId,
          model: generationHistory.model,
          runCost: generationHistory.runCost,
          errorMessage: generationHistory.errorMessage,
          errorDetail: generationHistory.errorDetail,
        })
        .from(generationHistory)
        .leftJoin(users, eq(generationHistory.userId, users.id))
        .where(and(...conditions))
        .orderBy(desc(generationHistory.createdAt))
        .limit(limit),

      db
        .select({
          last24h: sql<number>`(count(*) filter (where ${generationHistory.createdAt} > now() - interval '24 hours'))::int`,
          last7d: sql<number>`count(*)::int`,
        })
        .from(generationHistory)
        .where(
          and(
            eq(generationHistory.status, "failed"),
            gt(generationHistory.createdAt, sql`now() - interval '7 days'`),
          ),
        ),
    ]);

    const counts = countRows[0];

    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      failures: rows,
      counts: {
        last24h: counts?.last24h ?? 0,
        last7d: counts?.last7d ?? 0,
      },
      nextCursor: rows.length === limit ? rows[rows.length - 1]?.createdAt.toISOString() : null,
    });
  }),
);

export default router;
