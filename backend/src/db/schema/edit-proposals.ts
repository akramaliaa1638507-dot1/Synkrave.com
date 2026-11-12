import { bigint, check, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { generationHistory, projects, users } from "./index";

/**
 * One row per preview of a chat edit (see lib/edit-proposals.ts). The model has already run, but
 * nothing is saved to the project and no credits are taken until Accept.
 *
 * status: open (waiting), accepting (an Accept is running), accepted, rejected, stale (the project
 * moved to a newer version first), expired. `credits` is the exact amount Accept takes, worked out
 * when the preview was made.
 *
 * The table is created by hand in Neon with backend/manual-sql/2026-10-29_edit_proposals.sql.
 * Mirrors that file: keep the two in step.
 */
export type EditProposalStatus = "open" | "accepting" | "accepted" | "rejected" | "stale" | "expired";

export const editProposals = pgTable(
  "edit_proposals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    baseRevision: integer("base_revision").notNull(),
    /** The revision the project gets when this is accepted (baseRevision + 1). */
    revision: integer("revision").notNull(),
    instruction: text("instruction").notNull(),
    /** RunnableModel.id (not the provider's model string). */
    model: text("model").notNull(),
    kind: text("kind").notNull(),
    blueprint: jsonb("blueprint").$type<Record<string, unknown>>().notNull(),
    summary: text("summary").notNull().default(""),
    applied: integer("applied").notNull().default(0),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    /** What the provider billed us for the preview. Ours even when the preview is rejected. */
    costMicroUsd: bigint("cost_micro_usd", { mode: "number" }).notNull(),
    credits: integer("credits").notNull(),
    status: text("status").$type<EditProposalStatus>().notNull().default("open"),
    /** Set when Accept finishes: the history row that was charged. */
    generationId: uuid("generation_id").references(() => generationHistory.id, { onDelete: "set null" }),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("edit_proposals_one_active_per_project_uidx")
      .on(t.projectId)
      .where(sql`${t.status} in ('open', 'accepting')`),
    index("edit_proposals_user_created_idx").on(t.userId, t.createdAt),
    check("edit_proposals_status_valid", sql`${t.status} in ('open', 'accepting', 'accepted', 'rejected', 'stale', 'expired')`),
    check("edit_proposals_revisions_positive", sql`${t.baseRevision} > 0 and ${t.revision} > 0`),
    check(
      "edit_proposals_usage_non_negative",
      sql`${t.inputTokens} >= 0 and ${t.outputTokens} >= 0 and ${t.costMicroUsd} >= 0 and ${t.credits} >= 0`,
    ),
    check("edit_proposals_instruction_length", sql`char_length(btrim(${t.instruction})) between 1 and 4000`),
  ],
);

export type EditProposalRow = typeof editProposals.$inferSelect;
