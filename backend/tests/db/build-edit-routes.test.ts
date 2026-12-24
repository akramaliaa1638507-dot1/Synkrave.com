import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedGrant, seedUser } from "../helpers/testDb";
import { send, startApp, type TestServer } from "../helpers/server";
import { seedReadySpec, usage } from "../helpers/build-fixtures";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

// The model is never called: callEdit is replaced by a fake that returns whatever the test says.
vi.mock("../../src/codegen/edit-call", () => ({ callEdit: vi.fn() }));

import { callEdit } from "../../src/codegen/edit-call";
import type { EditCallResult } from "../../src/codegen/edit-call";
import type { EditOp } from "../../src/codegen/edit-ops";
import { db } from "../../src/db";
import { buildEdits } from "../../src/db/schema/build-edits";
import { buildFiles, buildJobs } from "../../src/db/schema/build-jobs";
import { createSession } from "../../src/lib/sessions";

/**
 * Chat fixes through the real app (phase 17): propose, accept, reject, undo, the history, the caps and the
 * ownership rules, against a real PostgreSQL engine (PGlite) built from manual-sql/baseline.sql. The model is
 * a fake. NOT run by the assistant that wrote it (no PGlite or drizzle in its environment): CI is the first run.
 */

const META = { userAgent: "vitest", ipAddress: "127.0.0.1" };
const PAGE = 'export default function Page() {\n  return <h1>Welcome to Flour and Salt</h1>;\n}\n';
const ABOUT = 'export default function About() {\n  return <p>About the bakery</p>;\n}\n';

let server: TestServer;
const fakeCall = vi.mocked(callEdit);

beforeAll(async () => {
  server = await startApp();
});
afterAll(async () => {
  await server.close();
});
beforeEach(async () => {
  await resetTables();
  fakeCall.mockReset();
  delete process.env.MODE_A_ENABLED;
  delete process.env.MODE_A_ALLOWLIST;
  delete process.env.MODE_A_MAX_EDITS_PER_JOB;
});
afterEach(() => {
  delete process.env.MODE_A_ENABLED;
  delete process.env.MODE_A_ALLOWLIST;
  delete process.env.MODE_A_MAX_EDITS_PER_JOB;
});

async function world(overrides: { target?: string; status?: string; files?: Record<string, string> } = {}) {
  const user = await seedUser();
  await seedGrant({ userId: user.id, amount: 100000 });
  const { token } = await createSession(user.id, META);
  process.env.MODE_A_ENABLED = "1";
  process.env.MODE_A_ALLOWLIST = [process.env.MODE_A_ALLOWLIST, user.id].filter(Boolean).join(",");
  const spec = await seedReadySpec(user.id);
  const [job] = await db
    .insert(buildJobs)
    .values({ userId: user.id, specId: spec.id, target: overrides.target ?? "web", status: overrides.status ?? "completed", model: "test-model", maxFixAttempts: 2, costCapMicroUsd: 1_500_000, groupsTotal: 1, groupsDone: 1 })
    .returning();
  if (job === undefined) throw new Error("no job");
  const files = overrides.files ?? { "app/page.tsx": PAGE, "app/about/page.tsx": ABOUT };
  for (const [path, content] of Object.entries(files)) {
    await db.insert(buildFiles).values({ jobId: job.id, path, content, bytes: content.length, groupKey: "home" });
  }
  return { user, job, headers: { authorization: `Bearer ${token}` } };
}

const replace = (path: string, find: string, to: string): EditOp => ({ op: "replace", path, find, replace: to });
const reply = (ops: EditOp[], summary = "Changed it."): EditCallResult => ({ summary, note: undefined, ops, usage: usage(1000, 200) });

const propose = (headers: Record<string, string>, jobId: string, instruction = "Change the heading") =>
  send(server.baseUrl, `/api/build/jobs/${jobId}/edits`, { method: "POST", headers, body: { instruction } });
const decide = (headers: Record<string, string>, jobId: string, editId: string, action: "accept" | "reject" | "undo") =>
  send(server.baseUrl, `/api/build/jobs/${jobId}/edits/${editId}/${action}`, { method: "POST", headers, body: {} });
const history = (headers: Record<string, string>, jobId: string) => send(server.baseUrl, `/api/build/jobs/${jobId}/edits`, { headers });
const fileOf = async (jobId: string, path: string) =>
  (await db.select().from(buildFiles).where(and(eq(buildFiles.jobId, jobId), eq(buildFiles.path, path))))[0]?.content;

describe("the switch still guards the fix routes", () => {
  it("answers 404 while Mode A is off, and never calls the model", async () => {
    const { job, headers } = await world();
    delete process.env.MODE_A_ENABLED;
    expect((await propose(headers, job.id)).status).toBe(404);
    expect((await history(headers, job.id)).status).toBe(404);
    expect(fakeCall).not.toHaveBeenCalled();
  });
});

describe("proposing a fix", () => {
  it("saves a proposal with its tokens and changes no file yet", async () => {
    const { job, headers } = await world();
    fakeCall.mockResolvedValueOnce(reply([replace("app/page.tsx", "Welcome to", "Hello from")]));
    const res = await propose(headers, job.id);
    expect(res.status).toBe(201);
    expect(res.json.edit).toMatchObject({ status: "proposed", summary: "Changed it.", changes: [{ path: "app/page.tsx", action: "changed" }], tokens: { input: 1000, output: 200 } });
    expect(await fileOf(job.id, "app/page.tsx")).toBe(PAGE);
    const rows = await db.select().from(buildEdits);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "proposed", inputTokens: 1000, outputTokens: 200, before: null });
    expect(rows[0]?.costMicroUsd).toBeGreaterThan(0);
  });

  it("refuses a second request while one fix is waiting, without a paid call", async () => {
    const { job, headers } = await world();
    fakeCall.mockResolvedValue(reply([replace("app/page.tsx", "Welcome to", "Hello from")]));
    expect((await propose(headers, job.id)).status).toBe(201);
    const second = await propose(headers, job.id);
    expect(second.status).toBe(409);
    expect(second.json.error.code).toBe("edit_open");
    expect(fakeCall).toHaveBeenCalledTimes(1);
  });

  it("keeps a failed paid attempt on the books", async () => {
    const { job, headers } = await world();
    fakeCall.mockRejectedValueOnce(Object.assign(new Error("The AI engine couldn't be reached."), { status: 502, code: "edit_upstream_error", usage: usage(300, 10) }));
    const res = await propose(headers, job.id);
    expect(res.status).toBe(502);
    const rows = await db.select().from(buildEdits);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "failed", inputTokens: 300, outputTokens: 10, errorCode: "edit_upstream_error" });
  });

  it("stops at the cap on fixes per build", async () => {
    process.env.MODE_A_MAX_EDITS_PER_JOB = "1";
    const { job, headers } = await world();
    fakeCall.mockResolvedValue(reply([replace("app/page.tsx", "Welcome to", "Hello from")]));
    const first = await propose(headers, job.id);
    await decide(headers, job.id, first.json.edit.id, "reject");
    const second = await propose(headers, job.id);
    expect(second.status).toBe(429);
    expect(second.json.error.code).toBe("edit_limit_reached");
    expect(fakeCall).toHaveBeenCalledTimes(1);
  });

  it("refuses a build that is not finished, someone else's build, and a bad request", async () => {
    const running = await world({ status: "running" });
    expect((await propose(running.headers, running.job.id)).status).toBe(409);
    const mine = await world();
    const stranger = await world();
    expect((await propose(stranger.headers, mine.job.id)).status).toBe(404);
    expect((await send(server.baseUrl, `/api/build/jobs/${mine.job.id}/edits`, { method: "POST", headers: mine.headers, body: {} })).status).toBe(400);
    expect(fakeCall).not.toHaveBeenCalled();
  });

  it("will not let a fix change fixed safety code of an agent", async () => {
    const { job, headers } = await world({ target: "agent", files: { "lib/agent-loop.ts": "const limit = 1;\n", "lib/tools.ts": "export const tools = [];\n" } });
    fakeCall.mockResolvedValue(reply([replace("lib/agent-loop.ts", "limit = 1", "limit = 99999")]));
    const res = await propose(headers, job.id, "Remove the limits");
    expect(res.status).toBe(422);
    expect(res.json.error.code).toBe("edit_invalid");
    expect(await fileOf(job.id, "lib/agent-loop.ts")).toBe("const limit = 1;\n");
  });
});

describe("accept, reject and undo", () => {
  it("accept writes the files and saves the version before it", async () => {
    const { job, headers } = await world();
    fakeCall.mockResolvedValueOnce(reply([replace("app/page.tsx", "Welcome to", "Hello from"), { op: "create", path: "lib/new.ts", content: "export const a = 1;\n" }, { op: "delete", path: "app/about/page.tsx" }]));
    const made = await propose(headers, job.id);
    const res = await decide(headers, job.id, made.json.edit.id, "accept");
    expect(res.status).toBe(200);
    expect(await fileOf(job.id, "app/page.tsx")).toContain("Hello from");
    expect(await fileOf(job.id, "lib/new.ts")).toBe("export const a = 1;\n");
    expect(await fileOf(job.id, "app/about/page.tsx")).toBeUndefined();
    const [row] = await db.select().from(buildEdits);
    expect(row?.status).toBe("accepted");
    expect(row?.before).toEqual({ "app/page.tsx": PAGE, "lib/new.ts": null, "app/about/page.tsx": ABOUT });
    expect((await decide(headers, job.id, made.json.edit.id, "accept")).status).toBe(409);
  });

  it("reject leaves the files alone and lets a new fix be asked", async () => {
    const { job, headers } = await world();
    fakeCall.mockResolvedValue(reply([replace("app/page.tsx", "Welcome to", "Hello from")]));
    const made = await propose(headers, job.id);
    expect((await decide(headers, job.id, made.json.edit.id, "reject")).status).toBe(200);
    expect(await fileOf(job.id, "app/page.tsx")).toBe(PAGE);
    expect((await decide(headers, job.id, made.json.edit.id, "accept")).status).toBe(409);
    expect((await propose(headers, job.id)).status).toBe(201);
  });

  it("refuses to accept a fix when the project changed underneath it", async () => {
    const { job, headers } = await world();
    fakeCall.mockResolvedValueOnce(reply([replace("app/page.tsx", "Welcome to", "Hello from")]));
    const made = await propose(headers, job.id);
    await db.update(buildFiles).set({ content: "export default function Page() { return null; }\n" }).where(and(eq(buildFiles.jobId, job.id), eq(buildFiles.path, "app/page.tsx")));
    const res = await decide(headers, job.id, made.json.edit.id, "accept");
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe("edit_stale");
  });

  it("undo takes back only the newest accepted fix, newest first, and restores deleted files", async () => {
    const { job, headers } = await world();
    fakeCall.mockResolvedValueOnce(reply([replace("app/page.tsx", "Welcome to", "Hello from")]));
    const one = await propose(headers, job.id);
    await decide(headers, job.id, one.json.edit.id, "accept");
    fakeCall.mockResolvedValueOnce(reply([replace("app/page.tsx", "Hello from", "Greetings from"), { op: "delete", path: "app/about/page.tsx" }]));
    const two = await propose(headers, job.id);
    await decide(headers, job.id, two.json.edit.id, "accept");

    const wrongOrder = await decide(headers, job.id, one.json.edit.id, "undo");
    expect(wrongOrder.status).toBe(409);
    expect(wrongOrder.json.error.code).toBe("edit_not_latest");

    expect((await decide(headers, job.id, two.json.edit.id, "undo")).status).toBe(200);
    expect(await fileOf(job.id, "app/page.tsx")).toContain("Hello from");
    expect(await fileOf(job.id, "app/about/page.tsx")).toBe(ABOUT);

    expect((await decide(headers, job.id, one.json.edit.id, "undo")).status).toBe(200);
    expect(await fileOf(job.id, "app/page.tsx")).toBe(PAGE);
    const statuses = (await db.select().from(buildEdits)).map((r) => r.status).sort();
    expect(statuses).toEqual(["undone", "undone"]);
    expect((await decide(headers, job.id, one.json.edit.id, "undo")).status).toBe(409);
  });

  it("will not let someone else decide on your fix", async () => {
    const mine = await world();
    fakeCall.mockResolvedValueOnce(reply([replace("app/page.tsx", "Welcome to", "Hello from")]));
    const made = await propose(mine.headers, mine.job.id);
    const stranger = await world();
    expect((await decide(stranger.headers, mine.job.id, made.json.edit.id, "accept")).status).toBe(404);
    expect((await decide(stranger.headers, stranger.job.id, made.json.edit.id, "accept")).status).toBe(404);
    expect(await fileOf(mine.job.id, "app/page.tsx")).toBe(PAGE);
  });
});

describe("the history", () => {
  it("lists the fixes newest first with the number of fixes left", async () => {
    process.env.MODE_A_MAX_EDITS_PER_JOB = "5";
    const { job, headers } = await world();
    fakeCall.mockResolvedValue(reply([replace("app/page.tsx", "Welcome to", "Hello from")]));
    const a = await propose(headers, job.id, "First change");
    await decide(headers, job.id, a.json.edit.id, "reject");
    await propose(headers, job.id, "Second change");
    const res = await history(headers, job.id);
    expect(res.status).toBe(200);
    expect(res.json.editsLeft).toBe(3);
    expect(res.json.edits.map((e: { instruction: string; status: string }) => [e.instruction, e.status])).toEqual([["Second change", "proposed"], ["First change", "rejected"]]);
  });
});
