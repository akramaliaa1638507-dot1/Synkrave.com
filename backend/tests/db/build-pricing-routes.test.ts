import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedUser } from "../helpers/testDb";
import { send, startApp, type TestServer } from "../helpers/server";
import { seedReadySpec } from "../helpers/build-fixtures";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

import { db } from "../../src/db";
import { buildEdits } from "../../src/db/schema/build-edits";
import { buildJobs } from "../../src/db/schema/build-jobs";
import { users } from "../../src/db/schema";
import { createSession } from "../../src/lib/sessions";

/**
 * The two Mode A pricing routes of phase 19 through the real app, against PGlite: the admin cost view and
 * the ceilings shown to a person. NOT run by the assistant that wrote it (no PGlite or drizzle in its
 * environment): CI is the first run. Nothing here charges anyone, and neither does the code under test.
 */

const META = { userAgent: "vitest", ipAddress: "127.0.0.1" };
let server: TestServer;

beforeAll(async () => {
  server = await startApp();
});
afterAll(async () => {
  await server.close();
});
beforeEach(async () => {
  await resetTables();
  delete process.env.MODE_A_ENABLED;
  delete process.env.MODE_A_ALLOWLIST;
});
afterEach(() => {
  delete process.env.MODE_A_ENABLED;
  delete process.env.MODE_A_ALLOWLIST;
});

async function admin() {
  const user = await seedUser({ tier: "pro" });
  await db.update(users).set({ role: "admin" }).where(eq(users.id, user.id));
  const { token } = await createSession(user.id, META);
  return { user, headers: { authorization: `Bearer ${token}` } };
}

async function job(userId: string, over: { target?: string; status?: string; cost?: number } = {}) {
  const spec = await seedReadySpec(userId);
  const [row] = await db
    .insert(buildJobs)
    .values({
      userId, specId: spec.id, target: over.target ?? "web", status: over.status ?? "completed", model: "test-model", maxFixAttempts: 2,
      costCapMicroUsd: 1_500_000, groupsTotal: 1, groupsDone: 1, inputTokens: 1000, outputTokens: 500, costMicroUsd: over.cost ?? 300_000,
    })
    .returning();
  if (row === undefined) throw new Error("no job");
  return row;
}

describe("GET /api/admin/build-costs", () => {
  it("is for admins only", async () => {
    const plain = await seedUser();
    const { token } = await createSession(plain.id, META);
    expect((await send(server.baseUrl, "/api/admin/build-costs", { headers: { authorization: `Bearer ${token}` } })).status).toBe(403);
    expect((await send(server.baseUrl, "/api/admin/build-costs")).status).toBe(401);
  });

  it("answers an empty system with zeros", async () => {
    const { headers } = await admin();
    const res = await send(server.baseUrl, "/api/admin/build-costs", { headers });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ success: true, days: 30, jobsConsidered: 0, byTarget: {}, totals: { buildCostUsd: 0, fixCostUsd: 0 } });
  });

  it("reads finished builds with the cost of their chat fixes, and skips unfinished ones", async () => {
    const { user, headers } = await admin();
    const done = await job(user.id, { cost: 300_000 });
    await job(user.id, { status: "running" });
    await job(user.id, { target: "agent", status: "failed", cost: 100_000 });
    await db.insert(buildEdits).values([
      { userId: user.id, jobId: done.id, status: "accepted", instruction: "a", ops: [], changes: [], before: {}, model: "m", costMicroUsd: 40_000 },
      { userId: user.id, jobId: done.id, status: "failed", instruction: "b", ops: [], changes: [], model: "m", costMicroUsd: 10_000 },
    ]);
    const res = await send(server.baseUrl, "/api/admin/build-costs?days=7", { headers });
    expect(res.status).toBe(200);
    expect(res.json.days).toBe(7);
    expect(res.json.jobsConsidered).toBe(2);
    expect(res.json.byTarget.web).toMatchObject({ jobs: 1, completed: 1, avgCostUsd: 0.3, fixes: { count: 2, avgCostUsd: 0.025 } });
    expect(res.json.byTarget.agent).toMatchObject({ jobs: 1, failed: 1 });
    expect(res.json.totals.fixCostUsd).toBe(0.05);
    const webJob = res.json.jobs.find((j: { id: string }) => j.id === done.id);
    expect(webJob.fixes).toEqual({ count: 2, accepted: 1, failed: 1, costUsd: 0.05 });
    expect(webJob.creditsAtMargin).toBeGreaterThan(0);
  });

  it("refuses a bad number of days", async () => {
    const { headers } = await admin();
    for (const days of ["0", "91", "abc"]) expect((await send(server.baseUrl, `/api/admin/build-costs?days=${days}`, { headers })).status).toBe(400);
  });
});

describe("GET /api/build/pricing", () => {
  it("answers 404 while Mode A is off", async () => {
    const user = await seedUser();
    const { token } = await createSession(user.id, META);
    expect((await send(server.baseUrl, "/api/build/pricing", { headers: { authorization: `Bearer ${token}` } })).status).toBe(404);
  });

  it("shows ceilings, says people are charged, and never shows a typical price", async () => {
    const user = await seedUser({ tier: "pro" });
    const { token } = await createSession(user.id, META);
    process.env.MODE_A_ENABLED = "1";
    process.env.MODE_A_ALLOWLIST = user.id;
    const res = await send(server.baseUrl, "/api/build/pricing", { headers: { authorization: `Bearer ${token}` } });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ success: true, charging: "on", basis: "ceiling", margin: 2 });
    expect(res.json.maxCreditsPerBuild).toBeGreaterThan(res.json.maxCreditsPerFix);
    expect(res.json.maxFixesPerBuild).toBe(40);
    expect(res.json.typicalCredits).toBeUndefined();
  });
});

describe("build pricing per plan", () => {
  it("uses the lower margin for Elite", async () => {
    const user = await seedUser({ tier: "elite" });
    const { token } = await createSession(user.id, META);
    process.env.MODE_A_ENABLED = "1";
    const res = await send(server.baseUrl, "/api/build/pricing", { headers: { authorization: `Bearer ${token}` } });
    expect(res.json.margin).toBe(1.6);
  });
});

describe("GET /api/build/builds", () => {
  it("answers 404 while Mode A is off, and lists only my own builds, newest first, with the spec name", async () => {
    const me = await seedUser({ tier: "pro" });
    const other = await seedUser({ tier: "pro" });
    const { token } = await createSession(me.id, META);
    const headers = { authorization: `Bearer ${token}` };
    expect((await send(server.baseUrl, "/api/build/builds", { headers })).status).toBe(404);

    process.env.MODE_A_ENABLED = "1";
    process.env.MODE_A_ALLOWLIST = me.id;
    const first = await job(me.id, { target: "web" });
    const second = await job(me.id, { target: "agent", status: "running" });
    await job(other.id);
    const res = await send(server.baseUrl, "/api/build/builds", { headers });
    expect(res.status).toBe(200);
    expect(res.json.builds.map((b: { id: string }) => b.id)).toEqual([second.id, first.id]);
    expect(res.json.builds[0]).toMatchObject({ target: "agent", status: "running" });
    expect(typeof res.json.builds[0].name).toBe("string");
    expect(res.json.builds[0].files).toBeUndefined();
  });
});
