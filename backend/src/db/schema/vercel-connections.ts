import { sql } from "drizzle-orm";
import { check, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { users } from "./index";

/**
 * A person's saved link to their Vercel account, used by the preview deploy feature
 * (lib/vercel-api.ts).
 *
 * Why a table of its own and not git_connections: that table only allows 'github' and
 * 'bitbucket' (CHECK constraint and the GitProvider type), and Vercel isn't a Git host.
 * Keeping it separate leaves the Git export code untouched.
 *
 * - One connection per person (unique index). Connecting again replaces it.
 * - `encrypted_token` is the Vercel access token after lib/secret-box.ts. The plain token is
 *   never stored, logged or returned. Select `publicVercelConnectionColumns` unless the token
 *   itself is needed to call Vercel.
 * - `team_id` is optional and not secret. Set it to deploy into a Vercel team instead of the
 *   personal account.
 * - ON DELETE CASCADE, so deleting an account (routes/auth.ts, DELETE /auth/me) removes the
 *   saved token with it.
 * - The table is created by hand in Neon's SQL editor with
 *   backend/manual-sql/2026-10-07_vercel_connections.sql, like the other tables.
 * - The CHECKs use [.] and [A-Za-z0-9] instead of escapes because drizzle's sql tag mishandles
 *   backslashes.
 */

export const vercelConnections = pgTable(
  "vercel_connections",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The username shown in the app, as reported by Vercel when the token was checked. */
    accountLogin: text("account_login").notNull(),
    /** Looks like "team_abc123". Null means the personal account. */
    teamId: text("team_id"),
    encryptedToken: text("encrypted_token").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("vercel_connections_user_uidx").on(t.userId),
    check("vercel_connections_account_login_length", sql`char_length(btrim(${t.accountLogin})) between 1 and 100`),
    check("vercel_connections_team_id_format", sql`${t.teamId} is null or ${t.teamId} ~ '^team_[A-Za-z0-9]+$'`),
    check(
      "vercel_connections_token_format",
      sql`${t.encryptedToken} ~ '^v1[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+$'`,
    ),
  ],
);

/** Everything except the token. Use this for every select that ends up in an API response. */
export const publicVercelConnectionColumns = {
  id: vercelConnections.id,
  accountLogin: vercelConnections.accountLogin,
  teamId: vercelConnections.teamId,
  createdAt: vercelConnections.createdAt,
  lastUsedAt: vercelConnections.lastUsedAt,
} as const;

export type VercelConnection = typeof vercelConnections.$inferSelect;
export type InsertVercelConnection = typeof vercelConnections.$inferInsert;
