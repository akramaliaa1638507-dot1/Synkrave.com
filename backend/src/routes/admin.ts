import { and, desc, eq, ilike, isNull, lt, ne, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod/v4";
import { db, feedback, feedbackStatus, membershipTier, users, type UserRole } from "../db";
import { getAuth } from "../middleware/auth";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { recordAdminAction } from "../lib/adminAudit";

/**
 * Admin-only routes. Mounted behind requireRole("admin") in src/routes/index.ts — do not
 * add auth here again, and do not export this router mounted anywhere else.
 *
 *   GET   /admin/users              list + search + cursor pagination
 *   PATCH /admin/users/:id          change tier / role / disabled state (audited, see
 *                                   src/lib/adminAudit.ts; refuses to remove the last admin)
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
    /** Why the admin made the change. Optional for now, stored in the audit log when given. */
    reason: z.string().trim().min(3).max(300).optional(),
  })
  .refine((v) => v.tier !== undefined || v.role !== undefined || v.disabled !== undefined, {
    message: "Provide at least one field to update.",
  });

router.patch(
  "/users/:id",
  asyncHandler(async (req, res) => {
    const { user: actingAdmin } = getAuth(req);
    const targetId = z.uuid().parse(req.params.id);

    if (targetId === actingAdmin.id) {
      throw new HttpError(400, "cannot_edit_self", "Use a second admin account to change your own role or tier.");
    }

    const input = parseBody(updateUserSchema, req.body);

    // The read, the last-admin check, the update and the audit row all run in one transaction.
    const updated = await db.transaction(async (tx) => {
      const [before] = await tx
        .select({
          id: users.id,
          email: users.email,
          role: users.role,
          tier: users.tier,
          disabledAt: users.disabledAt,
        })
        .from(users)
        .where(eq(users.id, targetId))
        .limit(1);

      if (before === undefined) {
        throw new HttpError(404, "user_not_found", "No user with that id.");
      }

      // Work out what really changes. Sending the value a user already has changes nothing,
      // writes nothing and leaves no audit row.
      const patch: Record<string, unknown> = {};
      const changedBefore: Record<string, unknown> = {};
      const changedAfter: Record<string, unknown> = {};

      if (input.tier !== undefined && input.tier !== before.tier) {
        patch.tier = input.tier;
        changedBefore.tier = before.tier;
        changedAfter.tier = input.tier;
      }
      if (input.role !== undefined && input.role !== before.role) {
        patch.role = input.role;
        changedBefore.role = before.role;
        changedAfter.role = input.role;
      }
      if (input.disabled !== undefined && input.disabled !== (before.disabledAt !== null)) {
        patch.disabledAt = input.disabled ? new Date() : null;
        changedBefore.disabled = before.disabledAt !== null;
        changedAfter.disabled = input.disabled;
      }

      if (Object.keys(patch).length === 0) {
        return { id: before.id, email: before.email, role: before.role, tier: before.tier, disabledAt: before.disabledAt };
      }

      // Never let the last working admin lock everyone out of the panel.
      const losesAdmin =
        before.role === "admin" &&
        before.disabledAt === null &&
        (input.role === "user" || input.disabled === true);
      if (losesAdmin) {
        const [others] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(users)
          .where(and(eq(users.role, "admin"), isNull(users.disabledAt), ne(users.id, targetId)));
        if ((others?.count ?? 0) === 0) {
          throw new HttpError(
            409,
            "last_admin",
            "This is the only active admin. Make another admin first, then change this one.",
          );
        }
      }

      const [after] = await tx.update(users).set(patch).where(eq(users.id, targetId)).returning({
        id: users.id,
        email: users.email,
        role: users.role,
        tier: users.tier,
        disabledAt: users.disabledAt,
      });

      await recordAdminAction(tx, {
        actor: { id: actingAdmin.id, email: actingAdmin.email },
        action: "user.update",
        target: { id: before.id, email: before.email },
        before: changedBefore,
        after: changedAfter,
        reason: input.reason,
        ipAddress: req.ip,
      });

      return after;
    });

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
