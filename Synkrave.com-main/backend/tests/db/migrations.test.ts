import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import {
  applyPending,
  baselineExisting,
  checksumOf,
  fetchApplied,
  listMigrationNames,
  loadMigrations,
  planMigrations,
  tableExists,
  type MigrationDb,
} from "../../src/db/migrations";
import { getTestDb } from "../helpers/testDb";

/** PGlite is a real Postgres inside the test process. No Neon, no network. */
interface Executor {
  exec(text: string): Promise<unknown>;
  query(text: string, params?: unknown[]): Promise<{ rows: unknown[] }>;
}

function adapt(client: Executor, root?: PGlite): MigrationDb {
  return {
    exec: async (text) => {
      await client.exec(text);
    },
    query: async (text, params) => (await client.query(text, params === undefined ? undefined : [...params])).rows as Array<Record<string, unknown>>,
    transaction: async (work) => {
      if (root === undefined) throw new Error("no nested transactions in tests");
      return root.transaction(async (tx) => work(adapt(tx as unknown as Executor)));
    },
  };
}

function freshDb(): { client: PGlite; db: MigrationDb } {
  const client = new PGlite();
  return { client, db: adapt(client, client) };
}

function folder(files: Record<string, string>): string {
  const dir = mkdtempSync(path.join(tmpdir(), "migrations-"));
  for (const [name, sql] of Object.entries(files)) writeFileSync(path.join(dir, name), sql);
  return dir;
}

const MANUAL_SQL = path.resolve(process.cwd(), "manual-sql");

describe("migration files", () => {
  it("lists only dated migration files, never baseline.sql", () => {
    const names = listMigrationNames(MANUAL_SQL);
    expect(names.length).toBeGreaterThan(10);
    expect(names).not.toContain("baseline.sql");
    expect(names).toEqual([...names].sort());
  });

  it("gives the same checksum for Windows and Linux line endings", () => {
    expect(checksumOf("a\r\nb\r\n")).toBe(checksumOf("a\nb\n"));
    expect(checksumOf("a")).not.toBe(checksumOf("b"));
  });
});

describe("baseline.sql", () => {
  it("builds a database where every file in manual-sql is already recorded", async () => {
    const { client } = await getTestDb();
    const db = adapt(client as unknown as Executor);
    expect(await tableExists(db)).toBe(true);
    const plan = planMigrations(loadMigrations(MANUAL_SQL), await fetchApplied(db));
    // If this fails, a new file was added to manual-sql/ and baseline.sql was not updated.
    expect(plan.pending.map((file) => file.name)).toEqual([]);
    expect(plan.missing).toEqual([]);
  });
});

describe("running migrations", () => {
  it("refuses to run anything on a database that was never baselined", async () => {
    const { db } = freshDb();
    expect(await tableExists(db)).toBe(false);
    const dir = folder({ "2026-01-01_one.sql": "CREATE TABLE one (id int);" });
    await expect(applyPending(db, loadMigrations(dir))).rejects.toThrow(/never baselined/);
  });

  it("baselines once and records nothing the second time", async () => {
    const { db } = freshDb();
    const files = loadMigrations(folder({ "2026-01-01_one.sql": "SELECT 1;", "2026-01-02_two.sql": "SELECT 2;" }));
    expect(await baselineExisting(db, files)).toEqual(["2026-01-01_one.sql", "2026-01-02_two.sql"]);
    expect(await baselineExisting(db, files)).toEqual([]);
    expect(planMigrations(files, await fetchApplied(db)).pending).toEqual([]);
  });

  it("applies only new files, in name order, and records them", async () => {
    const { client, db } = freshDb();
    const first = loadMigrations(folder({ "2026-01-01_zero.sql": "CREATE TABLE zero (id int);" }));
    await baselineExisting(db, first);

    const dir = folder({
      "2026-01-01_zero.sql": "CREATE TABLE zero (id int);",
      "2026-02-02_second.sql": "CREATE TABLE second (id int);",
      "2026-02-01_first.sql": "CREATE TABLE first_table (id int);",
    });
    expect(await applyPending(db, loadMigrations(dir))).toEqual(["2026-02-01_first.sql", "2026-02-02_second.sql"]);

    const tables = await client.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name",
    );
    expect(tables.rows.map((row) => row.table_name)).toEqual(expect.arrayContaining(["first_table", "second"]));
    expect(tables.rows.map((row) => row.table_name)).not.toContain("zero");
    expect(await applyPending(db, loadMigrations(dir))).toEqual([]);
  });

  it("rolls back a failing file completely and stops", async () => {
    const { client, db } = freshDb();
    await baselineExisting(db, loadMigrations(folder({ "2026-01-01_zero.sql": "SELECT 1;" })));

    const dir = folder({
      "2026-01-01_zero.sql": "SELECT 1;",
      "2026-02-01_bad.sql": "CREATE TABLE half_done (id int); SELEKT nonsense;",
      "2026-02-02_after.sql": "CREATE TABLE after_bad (id int);",
    });
    await expect(applyPending(db, loadMigrations(dir))).rejects.toThrow(/2026-02-01_bad\.sql failed and was rolled back/);

    const tables = await client.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'",
    );
    const names = tables.rows.map((row) => row.table_name);
    expect(names).not.toContain("half_done");
    expect(names).not.toContain("after_bad");
    expect([...(await fetchApplied(db)).keys()]).toEqual(["2026-01-01_zero.sql"]);
  });
});

describe("the plan", () => {
  it("warns about a file edited after it was applied and a record whose file is gone", () => {
    const files = [
      { name: "2026-01-01_a.sql", sql: "x", checksum: "new" },
      { name: "2026-01-02_b.sql", sql: "y", checksum: "same" },
    ];
    const applied = new Map<string, string | null>([
      ["2026-01-01_a.sql", "old"],
      ["2026-01-02_b.sql", "same"],
      ["2026-01-03_gone.sql", null],
    ]);
    const plan = planMigrations(files, applied);
    expect(plan.changed).toEqual(["2026-01-01_a.sql"]);
    expect(plan.missing).toEqual(["2026-01-03_gone.sql"]);
    expect(plan.pending).toEqual([]);
  });

  it("does not call a file changed when it was recorded without a checksum", () => {
    const files = [{ name: "2026-01-01_a.sql", sql: "x", checksum: "abc" }];
    expect(planMigrations(files, new Map([["2026-01-01_a.sql", null]])).changed).toEqual([]);
  });
});
