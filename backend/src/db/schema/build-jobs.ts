import { sql } from "drizzle-orm";
import { bigint, check, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { buildSpecs } from "./build-specs";
import { users } from "./index";

/**
 * One code generation job (phase 10) and the files it wrote.
 *
 * - status: pending (queued) -> running -> completed or failed. A failed job keeps its files, for debugging.
 * - One active job per person (the partial unique index), so one account cannot run many paid jobs at once.
 * - Money is kept as tokens plus cost_micro_usd, an UPPER BOUND worked out from config/models.ts
 *   (see codegen/job-cost.ts). cost_cap_micro_usd is the most this job may spend; the pipeline refuses to
 *   start a model call that could pass it. Nobody is charged yet (phase 17).
 * - groups_done counts finished groups, in plan order. It makes a retried step skip work already done.
 * - Created by hand in Neon with backend/manual-sql/2026-12-06_build_jobs.sql, like the other tables.
 */
export const BUILD_JOB_STATUSES = ["pending", "running", "completed", "failed"] as const;
export type BuildJobStatus = (typeof BUILD_JOB_STATUSES)[number];

export const buildJobs = pgTable(
  "build_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    specId: uuid("spec_id")
      .notNull()
      .references(() => buildSpecs.id, { onDelete: "cascade" }),
    target: text("target").notNull(),
    status: text("status").notNull(),
    stage: text("stage"),
    model: text("model").notNull(),
    plan: jsonb("plan"),
    groupsTotal: integer("groups_total").notNull().default(0),
    groupsDone: integer("groups_done").notNull().default(0),
    fixAttempts: integer("fix_attempts").notNull().default(0),
    maxFixAttempts: integer("max_fix_attempts").notNull(),
    costCapMicroUsd: bigint("cost_cap_micro_usd", { mode: "number" }).notNull(),
    costMicroUsd: bigint("cost_micro_usd", { mode: "number" }).notNull().default(0),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
    cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    errorDetail: text("error_detail"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [
    index("build_jobs_user_created_idx").on(t.userId, t.createdAt),
    uniqueIndex("build_jobs_one_active_per_user_uidx")
      .on(t.userId)
      .where(sql`${t.status} in ('pending', 'running')`),
    check("build_jobs_target_valid", sql`${t.target} in ('web', 'expo', 'agent', 'automation')`),
    check("build_jobs_status_valid", sql`${t.status} in ('pending', 'running', 'completed', 'failed')`),
    check("build_jobs_progress_valid", sql`${t.groupsDone} >= 0 and ${t.groupsDone} <= ${t.groupsTotal}`),
    check("build_jobs_attempts_valid", sql`${t.fixAttempts} >= 0 and ${t.maxFixAttempts} >= 0`),
    check("build_jobs_money_valid", sql`${t.costMicroUsd} >= 0 and ${t.costCapMicroUsd} > 0`),
    check(
      "build_jobs_tokens_nonnegative",
      sql`${t.inputTokens} >= 0 and ${t.outputTokens} >= 0 and ${t.cacheWriteTokens} >= 0 and ${t.cacheReadTokens} >= 0`,
    ),
    check(
      "build_jobs_error_lengths",
      sql`char_length(coalesce(${t.errorCode}, '')) <= 60 and char_length(coalesce(${t.errorMessage}, '')) <= 500 and char_length(coalesce(${t.errorDetail}, '')) <= 300`,
    ),
  ],
);

export const buildFiles = pgTable(
  "build_files",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => buildJobs.id, { onDelete: "cascade" }),
    path: text("path").notNull(),
    content: text("content").notNull(),
    bytes: integer("bytes").notNull(),
    /** The plan group that wrote it, or "scaffold" for files Synkrave wrote itself. */
    groupKey: text("group_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("build_files_job_path_uidx").on(t.jobId, t.path),
    check("build_files_path_length", sql`char_length(${t.path}) between 1 and 200`),
    check("build_files_content_length", sql`char_length(${t.content}) <= 100000`),
    check("build_files_bytes_nonnegative", sql`${t.bytes} >= 0`),
  ],
);

export type BuildJobRow = typeof buildJobs.$inferSelect;
export type BuildFileRow = typeof buildFiles.$inferSelect;
