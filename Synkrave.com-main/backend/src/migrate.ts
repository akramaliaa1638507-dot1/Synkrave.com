import path from "node:path";
import postgres from "postgres";
import { buildPostgresOptions } from "./db/client";
import {
  applyPending,
  baselineExisting,
  fetchApplied,
  loadMigrations,
  planMigrations,
  tableExists,
  type MigrationDb,
} from "./db/migrations";

/**
 * The migration record for the hand-written SQL in manual-sql/ (Phase 4, step 4).
 *
 *   npm run migrate                                      status only, changes nothing
 *   ALLOW_MIGRATE=yes npm run migrate -- --baseline      once, on a database that already has the files
 *   ALLOW_MIGRATE=yes npm run migrate -- --apply         runs the files that have no record yet
 *
 * It needs DATABASE_URL. Run it from the backend folder.
 */

type Sql = postgres.Sql;

function adapt(sql: Sql): MigrationDb {
  return {
    exec: async (text) => {
      await sql.unsafe(text);
    },
    query: async (text, params) => {
      const rows = await sql.unsafe(text, params === undefined ? [] : ([...params] as never));
      return [...rows] as unknown as Array<Record<string, unknown>>;
    },
    transaction: async <T>(work: (tx: MigrationDb) => Promise<T>): Promise<T> => {
      const result = await sql.begin(async (tx) => work(adapt(tx as unknown as Sql)));
      return result as unknown as T;
    },
  };
}

async function main(): Promise<number> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("DATABASE_URL is not set.");
    return 1;
  }
  const mode = process.argv.includes("--apply") ? "apply" : process.argv.includes("--baseline") ? "baseline" : "status";
  if (mode !== "status" && process.env.ALLOW_MIGRATE !== "yes") {
    console.error(`--${mode} changes the database. Set ALLOW_MIGRATE=yes to confirm.`);
    return 1;
  }

  const files = loadMigrations(path.resolve(process.cwd(), "manual-sql"));
  const sql = postgres(connectionString, buildPostgresOptions(connectionString));
  try {
    const db = adapt(sql);
    if (mode === "baseline") {
      const recorded = await baselineExisting(db, files);
      console.log(`Recorded ${recorded.length} file(s) as already applied (not run):`);
      recorded.forEach((name) => console.log(`  ${name}`));
      return 0;
    }
    if (mode === "apply") {
      const ran = await applyPending(db, files);
      console.log(ran.length === 0 ? "Nothing to apply." : `Applied ${ran.length} file(s):`);
      ran.forEach((name) => console.log(`  ${name}`));
      return 0;
    }

    if (!(await tableExists(db))) {
      console.log("schema_migrations does not exist yet. For a database that already has these files, run once:");
      console.log("  ALLOW_MIGRATE=yes npm run migrate -- --baseline");
      console.log(`${files.length} migration file(s) found in manual-sql/.`);
      return 0;
    }
    const plan = planMigrations(files, await fetchApplied(db));
    console.log(`${files.length} file(s) in manual-sql/, ${plan.pending.length} without a record.`);
    plan.pending.forEach((file) => console.log(`  pending: ${file.name}`));
    plan.changed.forEach((name) => console.log(`  WARNING changed after it was applied: ${name}`));
    plan.missing.forEach((name) => console.log(`  WARNING recorded but the file is gone: ${name}`));
    return 0;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
