import { sql } from "drizzle-orm";
import { bigint, check, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { buildJobs } from "./build-jobs";
import { users } from "./index";

/**
 * One chat fix on a generated project (phase 17), and the version history of the project.
 *
 * - A NEW table on purpose: the old edit_proposals table is blueprint-only (its shape expects blueprint
 *   patch operations), so file edits do not fit it and it stays untouched.
 * - status: proposed (waiting for Accept or Reject) -> accepted or rejected. An accepted edit can later be
 *   undone (undone). A paid attempt that produced nothing usable is kept as failed, with its tokens, so
 *   every paid call has a row and counts towards the per-build cap on fixes.
 * - ops: the file operations the model proposed (replace, create, delete). changes: the same as a short list
 *   of paths and actions for the screen. before: the content of each touched file BEFORE the edit was accepted
 *   (null for a file that did not exist), saved at Accept time, and what Undo puts back. That makes the table
 *   the version history: accepted edits in order of decided_at.
 * - One open proposal per build at a time (the partial unique index), so one build cannot collect several
 *   paid, unreviewed proposals.
 * - Money is tokens plus cost_micro_usd, an UPPER BOUND worked out from config/models.ts (codegen/job-cost.ts).
 *   Nobody is charged yet (phase 19).
 * - Created by hand in Neon with backend/manual-sql/2026-12-07_build_edits.sql, like the other tables.
 *   ON DELETE CASCADE, so deleting a build or an account removes its fixes.
 */
export const BUILD_EDIT_STATUSES = ["proposed", "accepted", "rejected", "undone", "failed"] as const;
export type BuildEditStatus = (typeof BUILD_EDIT_STATUSES)[number];

export const buildEdits = pgTable(
  "build_edits",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    jobId: uuid("job_id")
      .notNull()
      .references(() => buildJobs.id, { onDelete: "cascade" }),
    status: text("status").notNull(),
    instruction: text("instruction").notNull(),
    summary: text("summary"),
    note: text("note"),
    ops: jsonb("ops").notNull(),
    changes: jsonb("changes").notNull(),
    before: jsonb("before"),
    model: text("model").notNull(),
    attempts: integer("attempts").notNull().default(1),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
    cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
    costMicroUsd: bigint("cost_micro_usd", { mode: "number" }).notNull().default(0),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
  },
  (t) => [
    index("build_edits_job_created_idx").on(t.jobId, t.createdAt),
    uniqueIndex("build_edits_one_open_per_job_uidx")
      .on(t.jobId)
      .where(sql`${t.status} = 'proposed'`),
    check("build_edits_status_valid", sql`${t.status} in ('proposed', 'accepted', 'rejected', 'undone', 'failed')`),
    check("build_edits_instruction_length", sql`char_length(${t.instruction}) between 1 and 1000`),
    check(
      "build_edits_text_lengths",
      sql`char_length(coalesce(${t.summary}, '')) <= 400 and char_length(coalesce(${t.note}, '')) <= 600 and char_length(coalesce(${t.errorCode}, '')) <= 60 and char_length(coalesce(${t.errorMessage}, '')) <= 500`,
    ),
    check("build_edits_ops_is_array", sql`jsonb_typeof(${t.ops}) = 'array' and jsonb_typeof(${t.changes}) = 'array'`),
    check("build_edits_before_is_object", sql`${t.before} is null or jsonb_typeof(${t.before}) = 'object'`),
    check("build_edits_before_when_applied", sql`${t.status} not in ('accepted', 'undone') or ${t.before} is not null`),
    check(
      "build_edits_tokens_nonnegative",
      sql`${t.inputTokens} >= 0 and ${t.outputTokens} >= 0 and ${t.cacheWriteTokens} >= 0 and ${t.cacheReadTokens} >= 0 and ${t.costMicroUsd} >= 0 and ${t.attempts} >= 1`,
    ),
  ],
);

export type BuildEditRow = typeof buildEdits.$inferSelect;
