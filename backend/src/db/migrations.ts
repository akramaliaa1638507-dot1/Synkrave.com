import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * The record of which hand-written SQL files have run (Phase 4, step 4).
 *
 * The schema changes by hand: a reviewed SQL file in backend/manual-sql/ is run in Neon. Until now
 * nothing said which files had run where. The table schema_migrations holds one row per file.
 * This module is pure logic around that table. It talks to the database only through
 * MigrationDb, so the tests can use PGlite and the script (src/migrate.ts) can use postgres.js.
 *
 * Rules:
 * - A migration file is named YYYY-MM-DD_some_name.sql. baseline.sql is not a migration.
 * - Files are applied in name order, each in its own transaction, and recorded in the same
 *   transaction. A failing file changes nothing and stops the run.
 * - Nothing is applied to a database that has no records at all. That would re-run old files
 *   on a database that already has their effects. Use "baseline" there instead.
 */

export const MIGRATION_FILE_PATTERN = /^\d{4}-\d{2}-\d{2}_[a-z0-9_]+\.sql$/;

/** Same statement as in manual-sql/2026-11-14_schema_migrations.sql and in baseline.sql. */
export const SCHEMA_MIGRATIONS_DDL = `CREATE TABLE IF NOT EXISTS schema_migrations (
  filename   text PRIMARY KEY,
  checksum   text,
  applied_at timestamptz NOT NULL DEFAULT now(),
  note       text
)`;

export interface MigrationDb {
  /** Runs text that may hold several statements. */
  exec(text: string): Promise<void>;
  /** Runs ONE statement with $1, $2 parameters and returns its rows. */
  query(text: string, params?: readonly unknown[]): Promise<Array<Record<string, unknown>>>;
  /** Runs `work` in a transaction. If it throws, everything it did is rolled back. */
  transaction<T>(work: (tx: MigrationDb) => Promise<T>): Promise<T>;
}

export interface MigrationFile {
  name: string;
  sql: string;
  checksum: string;
}

export interface MigrationPlan {
  /** Files with no record yet, in the order they must run. */
  pending: MigrationFile[];
  /** Recorded files whose text changed afterwards. A warning: an applied file must not be edited. */
  changed: string[];
  /** Recorded files that no longer exist in the folder. */
  missing: string[];
}

/** Line endings are normalised, so a checkout on Windows gives the same checksum as on Linux. */
export function checksumOf(sql: string): string {
  return createHash("sha256").update(sql.replace(/\r\n/g, "\n")).digest("hex");
}

export function listMigrationNames(dir: string): string[] {
  return readdirSync(dir)
    .filter((name) => MIGRATION_FILE_PATTERN.test(name))
    .sort();
}

export function loadMigrations(dir: string): MigrationFile[] {
  return listMigrationNames(dir).map((name) => {
    const sql = readFileSync(path.join(dir, name), "utf8");
    return { name, sql, checksum: checksumOf(sql) };
  });
}

/** Recorded file name -> checksum (null when it was recorded without one). */
export async function fetchApplied(db: MigrationDb): Promise<Map<string, string | null>> {
  const rows = await db.query("SELECT filename, checksum FROM schema_migrations ORDER BY filename");
  const applied = new Map<string, string | null>();
  for (const row of rows) {
    applied.set(String(row.filename), typeof row.checksum === "string" ? row.checksum : null);
  }
  return applied;
}

export async function tableExists(db: MigrationDb): Promise<boolean> {
  const rows = await db.query("SELECT to_regclass('public.schema_migrations') IS NOT NULL AS present");
  return rows[0]?.present === true;
}

export function planMigrations(files: readonly MigrationFile[], applied: ReadonlyMap<string, string | null>): MigrationPlan {
  const names = new Set(files.map((file) => file.name));
  return {
    pending: files.filter((file) => !applied.has(file.name)),
    changed: files
      .filter((file) => {
        const recorded = applied.get(file.name);
        return typeof recorded === "string" && recorded !== file.checksum;
      })
      .map((file) => file.name),
    missing: [...applied.keys()].filter((name) => !names.has(name)).sort(),
  };
}

const INSERT_ROW = `INSERT INTO schema_migrations (filename, checksum, note) VALUES ($1, $2, $3) ON CONFLICT (filename) DO NOTHING`;

/**
 * Runs the pending files in order. Refuses when the table is empty but files exist: that is an
 * existing database that was never baselined. Returns the names that ran.
 */
export async function applyPending(db: MigrationDb, files: readonly MigrationFile[]): Promise<string[]> {
  await db.exec(SCHEMA_MIGRATIONS_DDL);
  const applied = await fetchApplied(db);
  if (applied.size === 0 && files.length > 0) {
    throw new Error(
      "schema_migrations is empty. This database was never baselined, so running every file again could break it. " +
        "Run baseline first (existing database), or build a new database from baseline.sql.",
    );
  }

  const ran: string[] = [];
  for (const file of planMigrations(files, applied).pending) {
    try {
      await db.transaction(async (tx) => {
        await tx.exec(file.sql);
        await tx.query(INSERT_ROW, [file.name, file.checksum, "applied by migrate"]);
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`Migration ${file.name} failed and was rolled back: ${reason}`);
    }
    ran.push(file.name);
  }
  return ran;
}

/** Records every file as already applied WITHOUT running it. For a database that already has them. */
export async function baselineExisting(db: MigrationDb, files: readonly MigrationFile[]): Promise<string[]> {
  await db.exec(SCHEMA_MIGRATIONS_DDL);
  const applied = await fetchApplied(db);
  const recorded: string[] = [];
  for (const file of files) {
    if (!applied.has(file.name)) {
      await db.query(INSERT_ROW, [file.name, file.checksum, "baseline: already applied by hand"]);
      recorded.push(file.name);
    }
  }
  return recorded;
}
