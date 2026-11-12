import { sql } from "drizzle-orm";
import { bigint, check, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * Money an admin added to the AI provider account (for example an Anthropic prepaid top-up).
 * The provider gives no API for the remaining balance, so an admin types each top-up here and
 * GET /admin/ai-balance subtracts the cost we recorded since then.
 *
 * - amount_micro_usd is in millionths of a dollar, like the cost columns elsewhere.
 * - Rows are only added, never edited. The newest row is the current starting balance.
 * - Created by hand in Neon with backend/manual-sql/2026-10-30_ai_balance_topups.sql.
 */
export const aiBalanceTopups = pgTable(
  "ai_balance_topups",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    amountMicroUsd: bigint("amount_micro_usd", { mode: "number" }).notNull(),
    toppedUpAt: timestamp("topped_up_at", { withTimezone: true }).notNull().defaultNow(),
    note: text("note"),
    /** When the low-balance email was last sent for this top-up. null = not sent yet. */
    lowAlertSentAt: timestamp("low_alert_sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ai_balance_topups_at_idx").on(t.toppedUpAt),
    check("ai_balance_topups_amount_positive", sql`${t.amountMicroUsd} > 0`),
    check("ai_balance_topups_note_length", sql`${t.note} is null or char_length(${t.note}) <= 200`),
  ],
);

export type AiBalanceTopupRow = typeof aiBalanceTopups.$inferSelect;
