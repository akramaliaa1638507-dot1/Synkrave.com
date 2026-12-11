import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./index";

/**
 * The short build spec of a Mode A build (phase 9), one row per attempt.
 *
 * - A new table on purpose. generation_history and projects.latest_blueprint have CHECK constraints
 *   that expect a blueprint shape, so a build spec does not fit them and they stay untouched.
 * - status is 'ready' (spec is set) or 'failed' (spec is null). A failed attempt keeps its tokens,
 *   because a broken answer still cost money. error_detail is admin-only and never sent to the app.
 * - Tokens only, no dollars: cost is worked out from config/models.ts when needed, so a rate
 *   change never leaves stale money in this table.
 * - Created by hand in Neon with backend/manual-sql/2026-12-06_build_specs.sql, like the other tables.
 *   ON DELETE CASCADE, so deleting an account removes its specs.
 */
export const BUILD_SPEC_STATUSES = ["ready", "failed"] as const;
export type BuildSpecStatus = (typeof BUILD_SPEC_STATUSES)[number];

export const buildSpecs = pgTable(
  "build_specs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    prompt: text("prompt").notNull(),
    spec: jsonb("spec"),
    status: text("status").notNull(),
    errorDetail: text("error_detail"),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("build_specs_user_created_idx").on(t.userId, t.createdAt),
    check(
      "build_specs_kind_valid",
      sql`${t.kind} in ('website', 'automation', 'agent', 'app', 'website_app', 'web_platform')`,
    ),
    check("build_specs_prompt_length", sql`char_length(${t.prompt}) between 1 and 4000`),
    check("build_specs_status_valid", sql`${t.status} in ('ready', 'failed')`),
    check(
      "build_specs_status_matches_spec",
      sql`(${t.status} = 'ready' and ${t.spec} is not null) or (${t.status} = 'failed' and ${t.spec} is null)`,
    ),
    check(
      "build_specs_spec_is_object",
      sql`${t.spec} is null or (jsonb_typeof(${t.spec}) = 'object' and ${t.spec}->>'spec_version' = '1')`,
    ),
    check("build_specs_error_detail_length", sql`${t.errorDetail} is null or char_length(${t.errorDetail}) <= 300`),
    check("build_specs_tokens_nonnegative", sql`${t.inputTokens} >= 0 and ${t.outputTokens} >= 0`),
  ],
);

export type BuildSpecRow = typeof buildSpecs.$inferSelect;
