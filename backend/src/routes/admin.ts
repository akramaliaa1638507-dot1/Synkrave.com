import { and, desc, eq, gt, ilike, isNull, lt, ne, or, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod/v4";
import {
  adminAuditLog,
  db,
  feedback,
  feedbackStatus,
  generationHistory,
  membershipTier,
  projects,
  subscriptions,
  tokenGrants,
  users,
  type UserRole,
} from "../db";
import { getAuth } from "../middleware/auth";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { ADMIN_ACTIONS, recordAdminAction } from "../lib/adminAudit";
import { getEntitledTier } from "../lib/billing-sync";
import { grantTokens } from "../lib/tokenWallet";

/**
 * Admin-only routes. Mounted behind requireRole("admin") in src/routes/index.ts — do not
 * add auth here again, and do not export this router mounted anywhere else.
 *
 *   GET   /admin/users              list + search + cursor pagination
 *   GET   /admin/refund-quote       unused share of each payment (?email=)
 *   GET   /admin/users/:id          one user: usage, balance, subscription, recent audit rows
 *   PATCH /admin/users/:id          change tier / role / disabled state (audited, see
 *                                   src/lib/adminAudit.ts; refuses to remove the last admin;
 *                                   refuses a tier change while the user has an active
 *                                   subscription, since Paddle owns that tier)
 *   POST  /admin/users/:id/credits  grant credits (audited, capped per call, never to yourself)
 *   GET   /admin/audit              the audit log: search by admin email, user email or reason, filter by action
 *   GET   /admin/feedback           list + filter by status (each row carries the sender's email)
 *   PATCH /admin/feedback/:id       change status (audited when the status really changes)
 */

const router = Router();

const LIST_LIMIT_DEFAULT = 25;
const LIST_LIMIT_MAX = 100;

/** Most credits one admin grant can add. A typo like 50000 instead of 500 is refused. */
const ADMIN_GRANT_MAX = 500;

const listUsersQuerySchema = z.object({
  query: z.string().trim().max(320).optional(),
  offset: z.coerce.number().int().min(0).max(100_000).optional(),
  limit: z.coerce.number().int().min(1).max(LIST_LIMIT_MAX).optional(),
});

/** Escape LIKE wildcards so "100%" or "a_b" in the search box match literally. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

router.get(
  "/users",
  asyncHandler(async (req, res) => {
    const input = listUsersQuerySchema.parse(req.query);
    const limit = input.limit ?? LIST_LIMIT_DEFAULT;
    const offset = input.offset ?? 0;

    const search = input.query
      ? sql`(${users.email} ilike ${`%${escapeLike(input.query)}%`} or ${users.displayName} ilike ${`%${escapeLike(input.query)}%`})`
      : undefined;

    // Offset paging is plenty for an admin list and, unlike a timestamp cursor, cannot skip
    // rows that share a created_at. Newest first, id as the tie-break so pages are stable.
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
      .where(search)
      .orderBy(desc(users.createdAt), desc(users.id))
      .limit(limit)
      .offset(offset);

    const [totalRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(search);
    const total = totalRow?.count ?? 0;

    res.setHeader("Cache-Control", "private, no-store");
    res.json({ users: rows, total, hasMore: offset + rows.length < total });
  }),
);

router.get(
  "/users/:id",
  asyncHandler(async (req, res) => {
    const targetId = z.uuid().parse(req.params.id);

    const [user] = await db
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        role: users.role,
        tier: users.tier,
        emailVerifiedAt: users.emailVerifiedAt,
        disabledAt: users.disabledAt,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
        hasPassword: sql<boolean>`${users.passwordHash} is not null`,
        hasGoogle: sql<boolean>`${users.googleSub} is not null`,
      })
      .from(users)
      .where(eq(users.id, targetId))
      .limit(1);

    if (user === undefined) {
      throw new HttpError(404, "user_not_found", "No user with that id.");
    }

    const [projectRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(projects)
      .where(eq(projects.userId, targetId));
    const [generationRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(generationHistory)
      .where(eq(generationHistory.userId, targetId));
    const [balanceRow] = await db
      .select({ balance: sql<number>`coalesce(sum(${tokenGrants.remaining}), 0)::int` })
      .from(tokenGrants)
      .where(and(eq(tokenGrants.userId, targetId), gt(tokenGrants.remaining, 0), gt(tokenGrants.expiresAt, sql`now()`)));
    const [subscription] = await db
      .select({
        status: subscriptions.status,
        tier: subscriptions.tier,
        billingInterval: subscriptions.billingInterval,
        cancelled: subscriptions.cancelled,
        renewsAt: subscriptions.renewsAt,
        endsAt: subscriptions.endsAt,
      })
      .from(subscriptions)
      .where(eq(subscriptions.userId, targetId))
      .orderBy(desc(subscriptions.createdAt))
      .limit(1);
    const recentActions = await db
      .select({
        id: adminAuditLog.id,
        actorEmail: adminAuditLog.actorEmail,
        action: adminAuditLog.action,
        beforeState: adminAuditLog.beforeState,
        afterState: adminAuditLog.afterState,
        reason: adminAuditLog.reason,
        createdAt: adminAuditLog.createdAt,
      })
      .from(adminAuditLog)
      .where(eq(adminAuditLog.targetUserId, targetId))
      .orderBy(desc(adminAuditLog.createdAt))
      .limit(10);

    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      user,
      usage: {
        projects: projectRow?.count ?? 0,
        generations: generationRow?.count ?? 0,
        creditBalance: balanceRow?.balance ?? 0,
      },
      subscription: subscription ?? null,
      recentActions,
    });
  }),
);

const updateUserSchema = z
  .strictObject({
    tier: z.enum(membershipTier.enumValues).optional(),
    role: z.enum(["user", "admin"] as [UserRole, ...UserRole[]]).optional(),
    disabled: z.boolean().optional(),
    /** Why the admin made the change. Required, and stored in the audit log. */
    reason: z.string().trim().min(3).max(300),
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
    const updated = await db.transaction(async (tx: any) => {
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

      // A subscriber's tier belongs to Paddle. An admin edit would be overwritten by the
      // next webhook event and would hide what the customer is really paying for.
      if (patch.tier !== undefined && (await getEntitledTier(tx, targetId)) !== null) {
        throw new HttpError(
          409,
          "has_active_subscription",
          "This user has an active subscription. Change their plan in Paddle, not here.",
        );
      }

      // Never let the last working admin lock everyone out of the panel.
      const losesAdmin = before.role === "admin" && before.disabledAt === null && (input.role === "user" || input.disabled === true);
      if (losesAdmin) {
        const [others] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(users)
          .where(and(eq(users.role, "admin"), isNull(users.disabledAt), ne(users.id, targetId)));
        if ((others?.count ?? 0) === 0) {
          throw new HttpError(409, "last_admin", "This is the only active admin. Make another admin first, then change this one.");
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

const grantCreditsSchema = z.strictObject({
  /** Whole credits, 1 to ADMIN_GRANT_MAX. Grants only: the database does not allow negatives. */
  amount: z.number().int().min(1).max(ADMIN_GRANT_MAX),
  /** Why the admin gave the credits. Required, and stored in the audit log. */
  reason: z.string().trim().min(3).max(300),
});

router.post(
  "/users/:id/credits",
  asyncHandler(async (req, res) => {
    const { user: actingAdmin } = getAuth(req);
    const targetId = z.uuid().parse(req.params.id);

    if (targetId === actingAdmin.id) {
      throw new HttpError(400, "cannot_edit_self", "Use a second admin account to grant credits to your own account.");
    }

    const input = parseBody(grantCreditsSchema, req.body);

    // The grant and its audit row commit together or not at all.
    const result = await db.transaction(async (tx: any) => {
      const [target] = await tx.select({ id: users.id, email: users.email }).from(users).where(eq(users.id, targetId)).limit(1);

      if (target === undefined) {
        throw new HttpError(404, "user_not_found", "No user with that id.");
      }

      const [balanceRow] = await tx
        .select({ balance: sql<number>`coalesce(sum(${tokenGrants.remaining}), 0)::int` })
        .from(tokenGrants)
        .where(and(eq(tokenGrants.userId, targetId), gt(tokenGrants.remaining, 0), gt(tokenGrants.expiresAt, sql`now()`)));
      const balanceBefore = balanceRow?.balance ?? 0;

      await grantTokens({
        userId: targetId,
        amount: input.amount,
        source: "admin_adjustment",
        note: `Admin grant: ${input.reason}`.slice(0, 300),
        tx,
      });

      await recordAdminAction(tx, {
        actor: { id: actingAdmin.id, email: actingAdmin.email },
        action: "credits.grant",
        target: { id: target.id, email: target.email },
        before: { creditBalance: balanceBefore },
        after: { creditBalance: balanceBefore + input.amount, granted: input.amount },
        reason: input.reason,
        ipAddress: req.ip,
      });

      return { granted: input.amount, creditBalance: balanceBefore + input.amount };
    });

    res.json(result);
  }),
);

const listAuditQuerySchema = z.object({
  /** Matches the admin's email, the affected user's email (snapshots stored on each row) or the reason text. */
  query: z.string().trim().max(320).optional(),
  action: z.enum(ADMIN_ACTIONS).optional(),
  offset: z.coerce.number().int().min(0).max(100_000).optional(),
  limit: z.coerce.number().int().min(1).max(LIST_LIMIT_MAX).optional(),
});

router.get(
  "/audit",
  asyncHandler(async (req, res) => {
    const input = listAuditQuerySchema.parse(req.query);
    const limit = input.limit ?? LIST_LIMIT_DEFAULT;
    const offset = input.offset ?? 0;

    const conditions = [];
    if (input.action) {
      conditions.push(eq(adminAuditLog.action, input.action));
    }
    if (input.query) {
      const pattern = `%${escapeLike(input.query)}%`;
      conditions.push(
        or(ilike(adminAuditLog.actorEmail, pattern), ilike(adminAuditLog.targetEmail, pattern), ilike(adminAuditLog.reason, pattern)),
      );
    }
    const where = conditions.length ? and(...conditions) : undefined;

    // The email columns are snapshots, so rows stay searchable after an account is deleted.
    // targetUserId is null once the target account is gone. ip_address is not returned here.
    const rows = await db
      .select({
        id: adminAuditLog.id,
        actorEmail: adminAuditLog.actorEmail,
        action: adminAuditLog.action,
        targetUserId: adminAuditLog.targetUserId,
        targetEmail: adminAuditLog.targetEmail,
        beforeState: adminAuditLog.beforeState,
        afterState: adminAuditLog.afterState,
        reason: adminAuditLog.reason,
        createdAt: adminAuditLog.createdAt,
      })
      .from(adminAuditLog)
      .where(where)
      .orderBy(desc(adminAuditLog.createdAt), desc(adminAuditLog.id))
      .limit(limit)
      .offset(offset);

    const [totalRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(adminAuditLog)
      .where(where);
    const total = totalRow?.count ?? 0;

    res.setHeader("Cache-Control", "private, no-store");
    res.json({ entries: rows, total, hasMore: offset + rows.length < total });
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

    // userEmail is null when the sender has since deleted their account (user_id is cleared then).
    const rows = await db
      .select({
        id: feedback.id,
        userId: feedback.userId,
        userEmail: users.email,
        tierAtSubmission: feedback.tierAtSubmission,
        rating: feedback.rating,
        comment: feedback.comment,
        status: feedback.status,
        createdAt: feedback.createdAt,
      })
      .from(feedback)
      .leftJoin(users, eq(feedback.userId, users.id))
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
    const { user: actingAdmin } = getAuth(req);
    const feedbackId = z.uuid().parse(req.params.id);
    const input = parseBody(updateFeedbackSchema, req.body);

    // The status change and its audit row commit together. Setting the status a message
    // already has changes nothing, writes nothing and leaves no audit row. No reason is
    // required: this is routine inbox triage, not an account change.
    const updated = await db.transaction(async (tx: any) => {
      const [before] = await tx.select().from(feedback).where(eq(feedback.id, feedbackId)).limit(1);

      if (before === undefined) {
        throw new HttpError(404, "feedback_not_found", "No feedback with that id.");
      }
      if (before.status === input.status) {
        return before;
      }

      const [after] = await tx.update(feedback).set({ status: input.status }).where(eq(feedback.id, feedbackId)).returning();

      await recordAdminAction(tx, {
        actor: { id: actingAdmin.id, email: actingAdmin.email },
        action: "feedback.status",
        before: { status: before.status },
        after: { status: input.status, feedbackId },
        ipAddress: req.ip,
      });

      return after;
    });

    res.json({ feedback: updated });
  }),
);

/**
 * How much of each recent payment's credits are unused, so the admin knows what share to refund in
 * Paddle: refund = price paid x unusedPercent. Read-only. Open /api/admin/refund-quote?email=...
 */
router.get(
  "/refund-quote",
  asyncHandler(async (req, res) => {
    const { email } = parseBody(z.strictObject({ email: z.email().max(320) }), req.query);
    const rows = await db
      .select({
        payment: tokenGrants.sourceRef,
        note: tokenGrants.note,
        credits: tokenGrants.amount,
        unused: tokenGrants.remaining,
        refunded: tokenGrants.revokedAt,
        paidAt: tokenGrants.createdAt,
      })
      .from(tokenGrants)
      .innerJoin(users, eq(users.id, tokenGrants.userId))
      .where(and(sql`lower(${users.email}) = ${email.toLowerCase()}`, sql`${tokenGrants.sourceRef} like 'paddle:txn:%'`))
      .orderBy(desc(tokenGrants.createdAt))
      .limit(12);
    res.json({
      success: true,
      payments: rows.map((row: { credits: number; unused: number }) => ({ ...row, unusedPercent: Math.floor((row.unused / row.credits) * 10000) / 100 })),
    });
  }),
);

export default router;
