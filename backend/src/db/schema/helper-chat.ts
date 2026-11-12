import { bigint, check, date, index, integer, pgTable, primaryKey, timestamp, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { users } from "./index";

/**
 * One row per user per UTC day for the free helper chatbot: how many messages were used, and
 * what the day's answers cost the AI provider (summed tokens and micro-dollars).
 *
 * The route (src/routes/helper-chat.ts, added in a later step) raises message_count with one
 * atomic "insert ... on conflict do update ... where message_count < limit" statement, so two
 * messages sent at the same moment can never get past the daily limit.
 *
 * The table is created by hand in Neon with backend/manual-sql/2026-10-12_helper_chat_usage.sql.
 * Mirrors that file: keep the two in step.
 */
export const helperChatUsage = pgTable(
  "helper_chat_usage",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The UTC calendar day, as "YYYY-MM-DD". */
    day: date("day", { mode: "string" }).notNull(),
    messageCount: integer("message_count").notNull().default(0),
    inputTokens: bigint("input_tokens", { mode: "number" }).notNull().default(0),
    outputTokens: bigint("output_tokens", { mode: "number" }).notNull().default(0),
    costMicroUsd: bigint("cost_micro_usd", { mode: "number" }).notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.day] }),
    index("helper_chat_usage_day_idx").on(t.day),
    check(
      "helper_chat_usage_counts_nonnegative",
      sql`${t.messageCount} >= 0 and ${t.inputTokens} >= 0 and ${t.outputTokens} >= 0 and ${t.costMicroUsd} >= 0`,
    ),
  ],
);

export type HelperChatUsageRow = typeof helperChatUsage.$inferSelect;
