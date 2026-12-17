import { sql } from "drizzle-orm";
import { check, doublePrecision, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { buildJobs } from "./build-jobs";
import { tokenGrants, users } from "./index";

/**
 * The credit ledger of Mode A (phase 19, part 2): what a build or a chat fix cost the person, and exactly
 * which token grants the credits came from, so a refund goes back to the same grants.
 *
 * - build_charges: one row per charge. kind build (one per build, enforced by a unique index) or fix (one per
 *   paid fix attempt). status reserved (credits taken, not yet decided), settled (the real cost kept, the rest
 *   returned) or refunded (everything returned, because the build failed or the fix gave nothing usable).
 *   reserved_credits is the ceiling taken at the start. charged_credits is what was kept (null until decided).
 *   usd_per_credit and margin are a snapshot of the pricing used, so settling later uses the same price.
 * - build_charge_draws: for each charge, how many credits came from which grant, and how many of them were
 *   returned. The existing generation_token_draws table points at the old generations table and cannot be reused.
 *
 * Nothing writes to these tables unless the switch MODE_A_CHARGING is on (codegen/charging-flag.ts). Created by
 * hand in Neon with backend/manual-sql/2026-12-08_build_charges.sql, like the other tables. ON DELETE CASCADE.
 */
export const BUILD_CHARGE_KINDS = ["build", "fix"] as const;
export const BUILD_CHARGE_STATUSES = ["reserved", "settled", "refunded"] as const;

export const buildCharges = pgTable(
  "build_charges",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    jobId: uuid("job_id")
      .notNull()
      .references(() => buildJobs.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    status: text("status").notNull(),
    reservedCredits: integer("reserved_credits").notNull(),
    chargedCredits: integer("charged_credits"),
    usdPerCredit: doublePrecision("usd_per_credit").notNull(),
    margin: doublePrecision("margin").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    settledAt: timestamp("settled_at", { withTimezone: true }),
  },
  (t) => [
    index("build_charges_job_idx").on(t.jobId),
    index("build_charges_user_status_idx").on(t.userId, t.status),
    uniqueIndex("build_charges_one_build_per_job_uidx")
      .on(t.jobId)
      .where(sql`${t.kind} = 'build'`),
    check("build_charges_kind_valid", sql`${t.kind} in ('build', 'fix')`),
    check("build_charges_status_valid", sql`${t.status} in ('reserved', 'settled', 'refunded')`),
    check("build_charges_reserved_positive", sql`${t.reservedCredits} > 0`),
    check("build_charges_pricing_positive", sql`${t.usdPerCredit} > 0 and ${t.margin} > 0`),
    check(
      "build_charges_charged_range",
      sql`${t.chargedCredits} is null or (${t.chargedCredits} >= 0 and ${t.chargedCredits} <= ${t.reservedCredits})`,
    ),
    check(
      "build_charges_state_consistent",
      sql`(${t.status} = 'reserved' and ${t.chargedCredits} is null and ${t.settledAt} is null) or (${t.status} = 'settled' and ${t.chargedCredits} is not null and ${t.settledAt} is not null) or (${t.status} = 'refunded' and ${t.chargedCredits} = 0 and ${t.settledAt} is not null)`,
    ),
  ],
);

export const buildChargeDraws = pgTable(
  "build_charge_draws",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    chargeId: uuid("charge_id")
      .notNull()
      .references(() => buildCharges.id, { onDelete: "cascade" }),
    grantId: uuid("grant_id")
      .notNull()
      .references(() => tokenGrants.id, { onDelete: "cascade" }),
    amount: integer("amount").notNull(),
    refundedAmount: integer("refunded_amount").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("build_charge_draws_charge_idx").on(t.chargeId),
    uniqueIndex("build_charge_draws_charge_grant_uidx").on(t.chargeId, t.grantId),
    check("build_charge_draws_amount_positive", sql`${t.amount} > 0`),
    check("build_charge_draws_refunded_range", sql`${t.refundedAmount} >= 0 and ${t.refundedAmount} <= ${t.amount}`),
  ],
);

export type BuildChargeRow = typeof buildCharges.$inferSelect;
export type BuildChargeDrawRow = typeof buildChargeDraws.$inferSelect;
