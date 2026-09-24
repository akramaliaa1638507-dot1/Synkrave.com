import { defineConfig } from "drizzle-kit";
import path from "path";

/**
 * Drizzle Kit configuration for @workspace/db.
 *
 * Workflow (the only supported one):
 *   1. Edit src/schema/index.ts.
 *   2. `pnpm run db:generate` writes a new SQL file into ./migrations.
 *   3. Review the SQL and commit it together with the schema change.
 *   4. `pnpm run db:migrate` applies pending migrations (release step only).
 *
 * `drizzle-kit push` is intentionally not exposed by any package script.
 * It diffs against the live database and can drop columns without a reviewable file.
 *
 * `generate` and `check` work offline, so DATABASE_URL is only required for `migrate`.
 */

const databaseUrl = process.env.DATABASE_URL;
const command = process.argv.slice(2).find((arg) => !arg.startsWith("-"));

if (command === "migrate") {
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL must be set to run migrations. Use a connection string that ends with ?sslmode=require for hosted databases.",
    );
  }

  if (process.env.VERCEL_ENV === "preview") {
    throw new Error(
      "Refusing to run migrations from a Vercel preview deployment. Run db:migrate from your release step against the production branch only.",
    );
  }
}

export default defineConfig({
  dialect: "postgresql",
  schema: path.join(__dirname, "./src/db/schema/index.ts"),
  out: path.join(__dirname, "./migrations"),
  migrations: {
    table: "__drizzle_migrations",
    schema: "drizzle",
  },
  verbose: true,
  ...(databaseUrl ? { dbCredentials: { url: databaseUrl } } : {}),
});
