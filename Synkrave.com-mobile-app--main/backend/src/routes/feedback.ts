import { and, eq, gt, sql } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { db, feedback } from "../db";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { getAuth, requireAuth } from "../middleware/auth";

/**
 * Feedback from signed-in users.
 *
 *   POST /api/feedback   { rating: 1-5, comment?: string (max 2000) } -> 201 { success: true }
 *
 * One submission per user per rolling 24 hours (429 feedback_limit). The plan is read from the
 * signed-in user on the server, never from the request. The admin inbox reads these rows
 * through GET /api/admin/feedback (routes/admin.ts).
 *
 * If the account is deleted later, the row stays and its user_id becomes null (the table's
 * foreign key is ON DELETE SET NULL), so the privacy page says feedback may be kept without a name.
 */

const submitSchema = z.strictObject({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(2000).optional(),
});

const router = Router();

router.post(
  "/feedback",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const input = parseBody(submitSchema, req.body);
    // An empty comment is stored as null: the table requires 1 to 2000 characters when present.
    const comment = input.comment && input.comment.length > 0 ? input.comment : null;

    const [recent] = await db
      .select({ id: feedback.id })
      .from(feedback)
      .where(and(eq(feedback.userId, user.id), gt(feedback.createdAt, sql`now() - interval '24 hours'`)))
      .limit(1);

    if (recent !== undefined) {
      throw new HttpError(429, "feedback_limit", "You already sent feedback today. Please try again tomorrow.");
    }

    await db.insert(feedback).values({
      userId: user.id,
      tierAtSubmission: user.tier,
      rating: input.rating,
      comment,
    });

    res.status(201).json({ success: true });
  }),
);

export default router;
