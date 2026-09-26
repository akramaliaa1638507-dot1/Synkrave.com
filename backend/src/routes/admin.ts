import { and, desc, eq, ilike, lt } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod/v4";
import { db, feedback, feedbackStatus, membershipTier, users, type UserRole } from "../db";
import { getAuth } from "../middleware/auth";
import { HttpError, asyncHandler, parseBody } from "../lib/http";

/**
 * Admin-only routes. Mounted behind requireRole("admin") in src/routes/index.ts — do not
 * add auth here again, and do not export this router mounted anywhere else.
 *
 *   GET   /admin/users              list + search + cursor pagination
 *   PATCH /admin/users/:id          change tier / role / disabled state
 *   GET   /admin/feedback           list + filter by status
 *   PATCH /admin/feedback/:id       change status
 */

const router = Router();

const LIST_LIMIT_DEFAULT = 25;
const LIST_LIMIT_MAX = 100;

const listUsersQuerySchema = z.object({
  query: z.string().trim().max(320).optional(),
  cursor: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(LIST_LIMIT_MAX).optional(),
});

router.get(
  "/users",
  asyncHandler(async (req, res) => {
    const input = listUsersQuerySchema.parse(req.query);
    const limit = input.limit ?? LIST_LIMIT_DEFAULT;

    const conditions = [];
    if (input.query) {
      conditions.push(ilike(users.email, `%${input.query}%`));
    }
    if (input.cursor) {
      conditions.push(lt(users.createdAt, new Date(input.cursor)));
    }

    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        role: users.role,
        tier: users.tier,
        disabledAt: users.disabledAt,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(users.createdAt))
      .limit(limit);

    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      users: rows,
      nextCursor: rows.length === limit ? rows[rows.length - 1]?.createdAt.toISOString() : null,
    });
  }),
);

const updateUserSchema = z
  .strictObject({
    tier: z.enum(membershipTier.enumValues).optional(),
    role: z.enum(["user", "admin"] as [UserRole, ...UserRole[]]).optional(),
    disabled: z.boolean().optional(),
  })
  .refine((v) => v.tier !== undefined || v.role !== undefined || v.disabled !== undefined, {
    message: "Provide at least one field to update.",
  });

router.patch(
  "/users/:id",
  asyncHandler(async (req, res) => {
    const { user: actingAdmin } = getAuth(req);
    const targetId = req.params.id;

    if (targetId === actingAdmin.id) {
      throw new HttpError(400, "cannot_edit_self", "Use a second admin account to change your own role or tier.");
    }

    const input = parseBody(updateUserSchema, req.body);

    const patch: Record<string, unknown> = {};
    if (input.tier !== undefined) patch.tier = input.tier;
    if (input.role !== undefined) patch.role = input.role;
    if (input.disabled !== undefined) patch.disabledAt = input.disabled ? new Date() : null;

    const [updated] = await db.update(users).set(patch).where(eq(users.id, targetId)).returning({
      id: users.id,
      email: users.email,
      role: users.role,
      tier: users.tier,
      disabledAt: users.disabledAt,
    });

    if (updated === undefined) {
      throw new HttpError(404, "user_not_found", "No user with that id.");
    }

    res.json({ user: updated });
  }),
);

const listFeedbackQuerySchema = z.object({
  status: z.enum(feedbackStatus.enumValues).optional(),
  cursor: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(LIST_LIMIT_MAX).optional(),
});

router.get(
  "/feedback",
  asyncHandler(async (req, res) => {
    const input = listFeedbackQuerySchema.parse(req.query);
    const limit = input.limit ?? LIST_LIMIT_DEFAULT;

    const conditions = [];
    if (input.status) {
      conditions.push(eq(feedback.status, input.status));
    }
    if (input.cursor) {
      conditions.push(lt(feedback.createdAt, new Date(input.cursor)));
    }

    const rows = await db
      .select()
      .from(feedback)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(feedback.createdAt))
      .limit(limit);

    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      feedback: rows,
      nextCursor: rows.length === limit ? rows[rows.length - 1]?.createdAt.toISOString() : null,
    });
  }),
);

const updateFeedbackSchema = z.strictObject({
  status: z.enum(feedbackStatus.enumValues),
});

router.patch(
  "/feedback/:id",
  asyncHandler(async (req, res) => {
    const input = parseBody(updateFeedbackSchema, req.body);

    const [updated] = await db
      .update(feedback)
      .set({ status: input.status })
      .where(eq(feedback.id, req.params.id))
      .returning();

    if (updated === undefined) {
      throw new HttpError(404, "feedback_not_found", "No feedback with that id.");
    }

    res.json({ feedback: updated });
  }),
);

export default router;
