import { sql } from "drizzle-orm";
import { check, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { users } from "./index";

/**
 * A person's saved link to GitHub or Bitbucket, used by the export (push to a repository)
 * and deploy features.
 *
 * - One connection per person per provider (unique index). Connecting again replaces it.
 * - `encrypted_token` is the access token after lib/secret-box.ts. The plain token is never
 *   stored, logged or returned. Select `publicGitConnectionColumns` unless the token itself
 *   is needed to call the provider.
 * - ON DELETE CASCADE, so deleting an account (routes/auth.ts, DELETE /auth/me) removes
 *   the saved tokens with it.
 * - The table is created by hand in Neon's SQL editor with
 *   backend/manual-sql/2026-10-07_git_connections.sql, like the other tables. It lives in its
 *   own file, exported from src/db/index.ts, so the 700-line schema/index.ts stays untouched.
 * - The CHECK on the token uses [.] instead of an escaped dot because drizzle's sql tag
 *   mishandles backslashes.
 */

export const GIT_PROVIDERS = ["github", "bitbucket"] as const;
export type GitProvider = (typeof GIT_PROVIDERS)[number];

export const gitConnections = pgTable(
  "git_connections",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").$type<GitProvider>().notNull(),
    /** The username shown in the app, as reported by the provider when the token was checked. */
    accountLogin: text("account_login").notNull(),
    encryptedToken: text("encrypted_token").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("git_connections_user_provider_uidx").on(t.userId, t.provider),
    check("git_connections_provider_valid", sql`${t.provider} in ('github', 'bitbucket')`),
    check("git_connections_account_login_length", sql`char_length(btrim(${t.accountLogin})) between 1 and 100`),
    check(
      "git_connections_token_format",
      sql`${t.encryptedToken} ~ '^v1[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+$'`,
    ),
  ],
);

/** Everything except the token. Use this for every select that ends up in an API response. */
export const publicGitConnectionColumns = {
  id: gitConnections.id,
  provider: gitConnections.provider,
  accountLogin: gitConnections.accountLogin,
  createdAt: gitConnections.createdAt,
  lastUsedAt: gitConnections.lastUsedAt,
} as const;

export type GitConnection = typeof gitConnections.$inferSelect;
export type InsertGitConnection = typeof gitConnections.$inferInsert;
