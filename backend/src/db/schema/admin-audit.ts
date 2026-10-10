import { check, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { users } from "./index";

/**
 * Append-only record of what an admin changed. One row per real change, written in the same
 * database transaction as the change itself (src/lib/adminAudit.ts), so there is never a
 * change without a row or a row without a change.
 *
 * - actor_email / target_email are snapshots that survive account deletion. The user id
 *   columns go to null (ON DELETE SET NULL) when an account is deleted.
 * - before_state / after_state hold only the fields that changed.
 * - Nothing in the API edits or deletes these rows. A database trigger is not used because
 *   the SET NULL foreign keys are updates and would be blocked.
 * - The table is created by hand in Neon with backend/manual-sql/2026-10-10_admin_audit_log.sql.
 */
export const adminAuditLog = pgTable(
  "admin_audit_log",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    actorEmail: text("actor_email").notNull(),
    action: text("action").notNull(),
    targetUserId: uuid("target_user_id").references(() => users.id, { onDelete: "set null" }),
    targetEmail: text("target_email"),
    beforeState: jsonb("before_state").$type<Record<string, unknown>>(),
    afterState: jsonb("after_state").$type<Record<string, unknown>>(),
    reason: text("reason"),
    ipAddress: text("ip_address"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("admin_audit_log_created_idx").on(t.createdAt),
    index("admin_audit_log_target_idx").on(t.targetUserId, t.createdAt),
    check(
      "admin_audit_log_reason_length",
      sql`${t.reason} is null or char_length(btrim(${t.reason})) between 1 and 300`,
    ),
    check("admin_audit_log_action_length", sql`char_length(${t.action}) between 1 and 80`),
  ],
);

export type AdminAuditRow = typeof adminAuditLog.$inferSelect;
