import { relations, sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { storedBlueprintSchema, type StoredBlueprint } from "./blueprint-kinds";

export * from "./blueprint";
export * from "./blueprint-common";
export * from "./website-blueprint";
export * from "./automation-blueprint";
export * from "./agent-blueprint";
export * from "./blueprint-kinds";
export * from "./blueprint-patch";
export * from "./blueprint-patch-apply";
export * from "./validation";

/**
 * Database schema for Synkrave. This file is the only place the schema is defined.
 *
 * Locking rules:
 * - The schema changes by hand: write a reviewed SQL file in backend/manual-sql/, run it in
 *   Neon, then update this file to match (and backend/manual-sql/baseline.sql, which rebuilds the
 *   whole database from scratch). drizzle-kit is not used, so there is no generate/push step.
 * - Roles, tiers and subscription state are written by trusted backend code only.
 *   Nothing in this file is meant to be filled from a raw request body.
 * - Rules Postgres can enforce are enforced by Postgres (CHECK, UNIQUE, FK). Zod runs
 *   before writes for anything Postgres cannot express.
 * - `users.tier` is the entitlement the backend reads for gating. `subscriptions`
 *   records billing state from Paddle. The webhook handler updates both in one
 *   transaction.
 *
 * Free tier rule (enforced here, not only in code):
 * - A user can never have more than one non-failed generation billed to the free tier
 *   (partial unique index). A failed generation does not use up the quota.
 * - The free tier is NOT restricted to a specific template — any template, including the
 *   freeform "custom" one, may be used for that one lifetime run. This was previously
 *   enforced by a CHECK constraint (generation_history_free_tier_template_only, since
 *   removed) that pinned free-tier generations to FREE_TEMPLATE_ID specifically. The
 *   constant and the "Simple Grocery Store" template built from it both still exist —
 *   they're just an ordinary template now, not a special free-tier-only one.
 * - Backend flow: mark stale `pending` rows as failed, insert a `pending` row (unique
 *   violation means the quota is gone or a run is in flight), call the model, then set
 *   the row to `completed` or `failed`.
 * - Plan limits (lifetime 1 for free, monthly caps for paid) live in backend code, not here.
 *
 * Token wallet (paid tiers only — free tier is still the unique-index mechanism above):
 * - `token_grants` is a ledger, not a balance column. Each row is one grant of tokens —
 *   from a tier allotment, a purchase, or a manual admin adjustment — with its own
 *   independent 365-day expiresAt from the moment it was granted. Balance is always
 *   computed as SUM(remaining) across non-expired rows, never stored as a single number.
 * - Consumption is FIFO: oldest grantedAt first. `generation_token_draws` records exactly
 *   which grants a given generation drew from and how much, so a refund (stale/failed run)
 *   can credit the precise grants that were spent — never a different or newer grant.
 * - A tier_allotment grant is issued ONLY from a verified Paddle webhook event
 *   (routes/webhooks.ts), immediately on any upgrade, never from an admin
 *   manually editing a user's tier (routes/admin.ts) — that must remain grant-free by design.
 */

/**
 * Template id of "Simple Grocery Store". No longer gates what the free tier may generate —
 * free accounts can use any template for their one lifetime run (see the Free tier rule
 * note above). Kept as a named constant because templates.ts still uses it as that
 * template's actual id.
 */
export const FREE_TEMPLATE_ID = "grocery" as const;

/* -------------------------------------------------------------------------- */
/* Enums                                                                      */
/* -------------------------------------------------------------------------- */

export const userRole = pgEnum("user_role", ["user", "admin"]);
// On-disk enum values, in this exact order: free, starter, pro, elite, enterprise.
// "pro" was originally "growth" — renamed with `ALTER TYPE membership_tier RENAME VALUE
// 'growth' TO 'pro'`, run by hand directly in Neon's SQL editor on 2026-09-26.
// "elite" and "enterprise" were added the same way, additively, via
// `ALTER TYPE membership_tier ADD VALUE IF NOT EXISTS ...`.
// A fresh database gets the final values directly from manual-sql/baseline.sql.
export const membershipTier = pgEnum("membership_tier", ["free", "starter", "pro", "elite", "enterprise"]);
export const projectStatus = pgEnum("project_status", ["active", "archived"]);
export const generationStatus = pgEnum("generation_status", ["pending", "completed", "failed"]);
export const billingProvider = pgEnum("billing_provider", ["lemonsqueezy", "paddle"]);
export const subscriptionStatus = pgEnum("subscription_status", [
  "on_trial",
  "active",
  "paused",
  "past_due",
  "unpaid",
  "cancelled",
  "expired",
]);
export const billingInterval = pgEnum("billing_interval", ["month", "year"]);
export const exportChannel = pgEnum("export_channel", ["github", "bitbucket", "download"]);
export const exportStatus = pgEnum("export_status", ["pending", "completed", "failed"]);
export const feedbackStatus = pgEnum("feedback_status", ["new", "reviewed", "archived"]);
/**
 * Token wallet grant source. Created by hand in Neon's SQL editor (along with the
 * token_grants and generation_token_draws tables) on 2026-10-05. This file matches what is live
 * in the database.
 */
export const tokenGrantSource = pgEnum("token_grant_source", ["tier_allotment", "purchase", "admin_adjustment"]);

export const USER_ROLES = userRole.enumValues;
export const MEMBERSHIP_TIERS = membershipTier.enumValues;
export const EXPORT_CHANNELS = exportChannel.enumValues;

export type UserRole = (typeof userRole.enumValues)[number];
export type MembershipTier = (typeof membershipTier.enumValues)[number];
export type ProjectStatus = (typeof projectStatus.enumValues)[number];
export type GenerationStatus = (typeof generationStatus.enumValues)[number];
export type BillingProvider = (typeof billingProvider.enumValues)[number];
export type SubscriptionStatus = (typeof subscriptionStatus.enumValues)[number];
export type BillingInterval = (typeof billingInterval.enumValues)[number];
export type ExportChannel = (typeof exportChannel.enumValues)[number];
export type ExportStatus = (typeof exportStatus.enumValues)[number];
export type FeedbackStatus = (typeof feedbackStatus.enumValues)[number];
export type TokenGrantSource = (typeof tokenGrantSource.enumValues)[number];

/* -------------------------------------------------------------------------- */
/* Shared SQL helpers                                                         */
/* -------------------------------------------------------------------------- */

const blueprintShapeCheck = (column: AnyPgColumn) =>
  sql`${column} is null or (
    jsonb_typeof(${column}) = 'object'
    and (${column} ->> 'app_name') is not null
    and (${column} ->> 'schema_version') is not null
  )`;

/* -------------------------------------------------------------------------- */
/* Users and sessions                                                         */
/* -------------------------------------------------------------------------- */

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: text("email").notNull().unique(),
    displayName: text("display_name"),
    /**
     * Profile photo URL taken from the Google account at Google sign-in (https only, max 2048
     * characters). Null for email-and-password accounts, which show initials instead.
     * Added by hand in Neon: ALTER TABLE users ADD COLUMN avatar_url text.
     */
    avatarUrl: text("avatar_url"),
    passwordHash: text("password_hash"),
    googleSub: text("google_sub").unique(),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    role: userRole("role").notNull().default("user"),
    tier: membershipTier("tier").notNull().default("free"),
    disabledAt: timestamp("disabled_at", { withTimezone: true }),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    failedLoginAttempts: integer("failed_login_attempts").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check("users_email_lowercase", sql`${t.email} = lower(${t.email})`),
    check("users_email_trimmed", sql`${t.email} = btrim(${t.email})`),
    check("users_email_length", sql`char_length(${t.email}) between 3 and 320`),
    check("users_display_name_length", sql`${t.displayName} is null or char_length(${t.displayName}) between 1 and 100`),
    check("users_avatar_url_length", sql`${t.avatarUrl} is null or char_length(${t.avatarUrl}) between 1 and 2048`),
    check("users_has_credential", sql`${t.passwordHash} is not null or ${t.googleSub} is not null`),
    check("users_failed_login_attempts_non_negative", sql`${t.failedLoginAttempts} >= 0`),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    userAgent: text("user_agent"),
    ipAddress: text("ip_address"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("sessions_user_id_idx").on(t.userId),
    index("sessions_expires_at_idx").on(t.expiresAt),
    check("sessions_token_hash_sha256_hex", sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
    check("sessions_expiry_after_creation", sql`${t.expiresAt} > ${t.createdAt}`),
  ],
);

/**
 * One-time passwords for the email password-reset flow.
 *
 * - `code_hash` is an HMAC-SHA256 of `${userId}:${code}` keyed with OTP_SECRET. The 6-digit
 *   code itself is never stored, and a leaked table cannot be brute-forced without the secret.
 * - At most one row per user is active at a time. Requesting a new code marks the previous
 *   active row as consumed. Rows are kept for a day so the backend can rate-limit requests.
 * - `attempts` is incremented atomically before a guess is compared, so parallel guesses
 *   cannot exceed the cap.
 * - Written by trusted backend code only (src/routes/passwordReset.ts).
 */
export const passkeys = pgTable(
  "passkeys",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    credentialId: text("credential_id").notNull().unique(),
    publicKey: text("public_key").notNull(),
    counter: bigint("counter", { mode: "number" }).notNull().default(0),
    synced: boolean("synced").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  },
  (table) => [index("passkeys_user_id_idx").on(table.userId)],
);

/** One row per passkey prompt in progress. Deleted when answered. */
export const passkeyChallenges = pgTable("passkey_challenges", {
  id: uuid("id").defaultRandom().primaryKey(),
  challenge: text("challenge").notNull(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const passwordResetOtps = pgTable(
  "password_reset_otps",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("password_reset_otps_user_created_idx").on(t.userId, t.createdAt),
    index("password_reset_otps_expires_at_idx").on(t.expiresAt),
    check("password_reset_otps_code_hash_sha256_hex", sql`${t.codeHash} ~ '^[0-9a-f]{64}$'`),
    check("password_reset_otps_attempts_non_negative", sql`${t.attempts} >= 0`),
    check("password_reset_otps_expiry_after_creation", sql`${t.expiresAt} > ${t.createdAt}`),
  ],
);

/* -------------------------------------------------------------------------- */
/* Projects and generation history                                            */
/* -------------------------------------------------------------------------- */

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    status: projectStatus("status").notNull().default("active"),
    latestBlueprint: jsonb("latest_blueprint").$type<StoredBlueprint>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("projects_user_id_idx").on(t.userId),
    check("projects_name_length", sql`char_length(btrim(${t.name})) between 1 and 120`),
    check("projects_description_length", sql`${t.description} is null or char_length(${t.description}) <= 2000`),
    check("projects_latest_blueprint_shape", blueprintShapeCheck(t.latestBlueprint)),
  ],
);

export const generationHistory = pgTable(
  "generation_history",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    templateId: text("template_id"),
    tierAtGeneration: membershipTier("tier_at_generation").notNull(),
    prompt: text("prompt").notNull(),
    blueprint: jsonb("blueprint").$type<StoredBlueprint>(),
    status: generationStatus("status").notNull().default("pending"),
    errorMessage: text("error_message"),
    /**
     * Admin-only note on WHY a run failed, e.g. "generation_upstream_error: upstream 400
     * invalid_request_error: ...". Never sent to the app. Written by src/lib/failure-detail.ts.
     * Added by hand in Neon: backend/manual-sql/2026-10-12_generation_error_detail.sql.
     */
    errorDetail: text("error_detail"),
    model: text("model"),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    costMicroUsd: bigint("cost_micro_usd", { mode: "number" }),
    /** One-line AI summary of a chat edit (max 1000 characters). Null for normal generations. */
    editSummary: text("edit_summary"),
    /** How many plan runs this generation consumes. 1 for the default model, more for expensive models. */
    runCost: integer("run_cost").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [
    index("generation_history_user_created_idx").on(t.userId, t.createdAt),
    index("generation_history_project_id_idx").on(t.projectId),
    index("generation_history_project_created_idx").on(t.projectId, t.createdAt.desc()),
    uniqueIndex("generation_history_one_free_per_user_uidx")
      .on(t.userId)
      .where(sql`${t.tierAtGeneration} = 'free' and ${t.status} in ('pending', 'completed')`),
    check("generation_history_prompt_length", sql`char_length(btrim(${t.prompt})) between 1 and 4000`),
    check("generation_history_blueprint_shape", blueprintShapeCheck(t.blueprint)),
    check("generation_history_completed_has_blueprint", sql`${t.status} <> 'completed' or ${t.blueprint} is not null`),
    check("generation_history_failed_has_error", sql`${t.status} <> 'failed' or ${t.errorMessage} is not null`),
    check("generation_history_run_cost_range", sql`${t.runCost} between 1 and 20`),
    check("generation_history_edit_summary_length", sql`${t.editSummary} is null or char_length(${t.editSummary}) <= 1000`),
    check("generation_history_error_detail_length", sql`${t.errorDetail} is null or char_length(${t.errorDetail}) <= 300`),
    check(
      "generation_history_usage_non_negative",
      sql`(${t.inputTokens} is null or ${t.inputTokens} >= 0)
        and (${t.outputTokens} is null or ${t.outputTokens} >= 0)
        and (${t.costMicroUsd} is null or ${t.costMicroUsd} >= 0)`,
    ),
  ],
);

/* -------------------------------------------------------------------------- */
/* Token wallet: grants ledger + per-generation draw records                  */
/* -------------------------------------------------------------------------- */

/**
 * One row per grant of tokens — never a balance. A user's spendable balance is always
 * SUM(remaining) across rows where expires_at is in the future. Each grant has its own
 * independent 365-day clock starting at grantedAt, set by the backend (see
 * src/lib/tokenWallet.ts), never by anything client-supplied.
 */
export const tokenGrants = pgTable(
  "token_grants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    source: tokenGrantSource("source").notNull(),
    amount: integer("amount").notNull(),
    remaining: integer("remaining").notNull(),
    grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    /** Free-form audit note, e.g. which webhook event or Paddle order produced this grant. */
    note: text("note"),
    /**
     * Idempotency key for grants minted from an external event, e.g. "paddle:txn:txn_123".
     * A second grant with the same (source, source_ref) is rejected by the unique index below,
     * so a replayed or reprocessed webhook can never grant twice. Null for admin grants.
     * Added by hand in Neon: backend/manual-sql/2026-10-11_token_grant_source_ref.sql.
     */
    sourceRef: text("source_ref"),
    /** Set when the payment behind this grant was refunded. A revoked grant never gets credits back. */
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("token_grants_user_active_idx").on(t.userId, t.expiresAt),
    uniqueIndex("token_grants_source_ref_uidx")
      .on(t.source, t.sourceRef)
      .where(sql`${t.sourceRef} is not null`),
    check("token_grants_source_ref_length", sql`${t.sourceRef} is null or char_length(${t.sourceRef}) between 1 and 200`),
    check("token_grants_amount_positive", sql`${t.amount} > 0`),
    check("token_grants_remaining_range", sql`${t.remaining} >= 0 and ${t.remaining} <= ${t.amount}`),
    check("token_grants_expiry_after_grant", sql`${t.expiresAt} > ${t.grantedAt}`),
  ],
);

/**
 * Records exactly which grant(s) a generation drew tokens from, and how much. This is what
 * makes a refund possible without guessing: refundGeneration() reads these rows for a
 * generation and credits each grant back by exactly what it gave, never a different or
 * newer grant. `refundedAmount` makes refunds idempotent — a second refund attempt for the
 * same generation credits nothing further once refundedAmount reaches amount.
 *
 * `grant_id` is ON DELETE CASCADE (matching the live database). It was originally RESTRICT,
 * but deleting a user cascades to both generation_history and token_grants, and a RESTRICT
 * foreign key can block that multi-table cascade depending on the order Postgres processes
 * it — which would make "Delete account" fail for anyone with token history.
 */
export const generationTokenDraws = pgTable(
  "generation_token_draws",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    generationId: uuid("generation_id")
      .notNull()
      .references(() => generationHistory.id, { onDelete: "cascade" }),
    grantId: uuid("grant_id")
      .notNull()
      .references(() => tokenGrants.id, { onDelete: "cascade" }),
    amount: integer("amount").notNull(),
    refundedAmount: integer("refunded_amount").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("generation_token_draws_generation_idx").on(t.generationId),
    index("generation_token_draws_grant_idx").on(t.grantId),
    check("generation_token_draws_amount_positive", sql`${t.amount} > 0`),
    check("generation_token_draws_refunded_range", sql`${t.refundedAmount} >= 0 and ${t.refundedAmount} <= ${t.amount}`),
  ],
);

/* -------------------------------------------------------------------------- */
/* Billing: Paddle subscriptions and webhook events                    */
/* -------------------------------------------------------------------------- */

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: billingProvider("provider").notNull().default("lemonsqueezy"),
    providerCustomerId: text("provider_customer_id").notNull(),
    providerSubscriptionId: text("provider_subscription_id").notNull(),
    providerVariantId: text("provider_variant_id").notNull(),
    /** Set while a self-serve upgrade waits for its payment event. */
    upgradeFromPriceId: text("upgrade_from_price_id"),
    upgradeToPriceId: text("upgrade_to_price_id"),
    upgradeRequestedAt: timestamp("upgrade_requested_at", { withTimezone: true }),
    tier: membershipTier("tier").notNull(),
    status: subscriptionStatus("status").notNull(),
    billingInterval: billingInterval("billing_interval").notNull(),
    cancelled: boolean("cancelled").notNull().default(false),
    trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
    renewsAt: timestamp("renews_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    lastPaymentCurrency: text("last_payment_currency"),
    lastPaymentAmountMinor: bigint("last_payment_amount_minor", { mode: "number" }),
    providerUpdatedAt: timestamp("provider_updated_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("subscriptions_provider_subscription_uidx").on(t.provider, t.providerSubscriptionId),
    index("subscriptions_user_id_idx").on(t.userId),
    index("subscriptions_provider_customer_idx").on(t.provider, t.providerCustomerId),
    check("subscriptions_paid_tier_only", sql`${t.tier} <> 'free'`),
    check("subscriptions_last_payment_currency_iso4217", sql`${t.lastPaymentCurrency} is null or ${t.lastPaymentCurrency} ~ '^[A-Z]{3}$'`),
    check("subscriptions_last_payment_amount_non_negative", sql`${t.lastPaymentAmountMinor} is null or ${t.lastPaymentAmountMinor} >= 0`),
    check("subscriptions_last_payment_pair", sql`(${t.lastPaymentCurrency} is null) = (${t.lastPaymentAmountMinor} is null)`),
  ],
);

/**
 * Raw webhook deliveries, kept for audit and idempotency.
 * `providerEventId` is a unique delivery key derived by the handler (for example a
 * SHA-256 of the raw request body), so a replayed delivery is rejected by the unique index.
 * Payloads can contain customer PII: apply a retention job.
 */
export const webhookEvents = pgTable(
  "webhook_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    provider: billingProvider("provider").notNull().default("lemonsqueezy"),
    providerEventId: text("provider_event_id").notNull(),
    eventType: text("event_type").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    attempts: integer("attempts").notNull().default(0),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    processingError: text("processing_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("webhook_events_provider_event_uidx").on(t.provider, t.providerEventId),
    index("webhook_events_unprocessed_idx")
      .on(t.createdAt)
      .where(sql`${t.processedAt} is null`),
    check("webhook_events_attempts_non_negative", sql`${t.attempts} >= 0`),
    check("webhook_events_payload_is_object", sql`jsonb_typeof(${t.payload}) = 'object'`),
  ],
);

/* -------------------------------------------------------------------------- */
/* Exports (GitHub, Bitbucket, local download)                                */
/* -------------------------------------------------------------------------- */

export const exportHistory = pgTable(
  "export_history",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    generationId: uuid("generation_id").references(() => generationHistory.id, {
      onDelete: "set null",
    }),
    channel: exportChannel("channel").notNull(),
    status: exportStatus("status").notNull().default("pending"),
    destination: text("destination"),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [
    index("export_history_user_created_idx").on(t.userId, t.createdAt),
    check("export_history_remote_has_destination", sql`${t.channel} = 'download' or ${t.destination} is not null`),
    check("export_history_failed_has_error", sql`${t.status} <> 'failed' or ${t.errorMessage} is not null`),
  ],
);

/* -------------------------------------------------------------------------- */
/* Feedback (written by the in-app support menu, read by the admin dashboard) */
/* -------------------------------------------------------------------------- */

/**
 * `user_id` is set to null if the user is removed, so ratings survive as anonymous data.
 * One submission per user per day is a backend rule, not a database rule.
 */
export const feedback = pgTable(
  "feedback",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    tierAtSubmission: membershipTier("tier_at_submission").notNull(),
    rating: integer("rating").notNull(),
    comment: text("comment"),
    status: feedbackStatus("status").notNull().default("new"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("feedback_user_id_idx").on(t.userId),
    index("feedback_created_idx").on(t.createdAt),
    index("feedback_status_created_idx").on(t.status, t.createdAt),
    check("feedback_rating_range", sql`${t.rating} between 1 and 5`),
    check("feedback_comment_length", sql`${t.comment} is null or char_length(btrim(${t.comment})) between 1 and 2000`),
  ],
);

/* -------------------------------------------------------------------------- */
/* Relations                                                                  */
/* -------------------------------------------------------------------------- */

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  passwordResetOtps: many(passwordResetOtps),
  projects: many(projects),
  generationHistory: many(generationHistory),
  subscriptions: many(subscriptions),
  exportHistory: many(exportHistory),
  feedback: many(feedback),
  tokenGrants: many(tokenGrants),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export const passwordResetOtpsRelations = relations(passwordResetOtps, ({ one }) => ({
  user: one(users, { fields: [passwordResetOtps.userId], references: [users.id] }),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  user: one(users, { fields: [projects.userId], references: [users.id] }),
  generationHistory: many(generationHistory),
  exportHistory: many(exportHistory),
}));

export const generationHistoryRelations = relations(generationHistory, ({ one, many }) => ({
  user: one(users, { fields: [generationHistory.userId], references: [users.id] }),
  project: one(projects, { fields: [generationHistory.projectId], references: [projects.id] }),
  exportHistory: many(exportHistory),
  tokenDraws: many(generationTokenDraws),
}));

export const tokenGrantsRelations = relations(tokenGrants, ({ one, many }) => ({
  user: one(users, { fields: [tokenGrants.userId], references: [users.id] }),
  draws: many(generationTokenDraws),
}));

export const generationTokenDrawsRelations = relations(generationTokenDraws, ({ one }) => ({
  generation: one(generationHistory, {
    fields: [generationTokenDraws.generationId],
    references: [generationHistory.id],
  }),
  grant: one(tokenGrants, { fields: [generationTokenDraws.grantId], references: [tokenGrants.id] }),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one }) => ({
  user: one(users, { fields: [subscriptions.userId], references: [users.id] }),
}));

export const exportHistoryRelations = relations(exportHistory, ({ one }) => ({
  user: one(users, { fields: [exportHistory.userId], references: [users.id] }),
  project: one(projects, { fields: [exportHistory.projectId], references: [projects.id] }),
  generation: one(generationHistory, {
    fields: [exportHistory.generationId],
    references: [generationHistory.id],
  }),
}));

export const feedbackRelations = relations(feedback, ({ one }) => ({
  user: one(users, { fields: [feedback.userId], references: [users.id] }),
}));

/* -------------------------------------------------------------------------- */
/* Safe projections                                                           */
/* -------------------------------------------------------------------------- */

/**
 * Use `db.select(publicUserColumns)` for anything that can reach a client.
 * It cannot leak password_hash or google_sub.
 */
export const publicUserColumns = {
  id: users.id,
  email: users.email,
  displayName: users.displayName,
  avatarUrl: users.avatarUrl,
  role: users.role,
  tier: users.tier,
  emailVerifiedAt: users.emailVerifiedAt,
  createdAt: users.createdAt,
} as const;

/* -------------------------------------------------------------------------- */
/* Insert schemas (trusted backend code only, never a raw request body)       */
/* -------------------------------------------------------------------------- */

/** Email as accepted anywhere in the backend: trimmed, lowercased, valid, at most 320 characters. */
export const emailInputSchema = z.string().trim().toLowerCase().pipe(z.email().max(320));

export const insertUserSchema = createInsertSchema(users, {
  email: emailInputSchema,
  displayName: z.string().trim().min(1).max(100).nullable().optional(),
  avatarUrl: z.string().trim().min(1).max(2048).startsWith("https://").nullable().optional(),
})
  .omit({
    id: true,
    role: true,
    tier: true,
    emailVerifiedAt: true,
    disabledAt: true,
    lastLoginAt: true,
    failedLoginAttempts: true,
    lockedUntil: true,
    createdAt: true,
    updatedAt: true,
  })
  .refine((value) => value.passwordHash != null || value.googleSub != null, {
    message: "A user needs a password hash or a Google identity",
  });

export const insertProjectSchema = createInsertSchema(projects, {
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).nullable().optional(),
  latestBlueprint: storedBlueprintSchema.nullable().optional(),
}).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertGenerationHistorySchema = createInsertSchema(generationHistory, {
  prompt: z.string().trim().min(1).max(4000),
  blueprint: storedBlueprintSchema.nullable().optional(),
}).omit({
  id: true,
  createdAt: true,
  completedAt: true,
});

export const insertFeedbackSchema = createInsertSchema(feedback, {
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(1).max(2000).nullable().optional(),
}).omit({
  id: true,
  status: true,
  createdAt: true,
});

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export type User = typeof users.$inferSelect;
export type PublicUser = Pick<User, keyof typeof publicUserColumns>;
export type Session = typeof sessions.$inferSelect;
export type PasswordResetOtp = typeof passwordResetOtps.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type GenerationHistory = typeof generationHistory.$inferSelect;
export type Subscription = typeof subscriptions.$inferSelect;
export type WebhookEvent = typeof webhookEvents.$inferSelect;
export type ExportHistory = typeof exportHistory.$inferSelect;
export type Feedback = typeof feedback.$inferSelect;
export type TokenGrant = typeof tokenGrants.$inferSelect;
export type GenerationTokenDraw = typeof generationTokenDraws.$inferSelect;

export type InsertUser = z.infer<typeof insertUserSchema>;
export type InsertProject = z.infer<typeof insertProjectSchema>;
export type InsertGenerationHistory = z.infer<typeof insertGenerationHistorySchema>;
export type InsertSession = typeof sessions.$inferInsert;
export type InsertSubscription = typeof subscriptions.$inferInsert;
export type InsertWebhookEvent = typeof webhookEvents.$inferInsert;
export type InsertExportHistory = typeof exportHistory.$inferInsert;
export type InsertFeedback = z.infer<typeof insertFeedbackSchema>;
export type InsertTokenGrant = typeof tokenGrants.$inferInsert;
export type InsertGenerationTokenDraw = typeof generationTokenDraws.$inferInsert;
