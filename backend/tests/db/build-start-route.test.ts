import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedGrant, seedUser } from "../helpers/testDb";
import { send, startApp, type TestServer } from "../helpers/server";
import { seedReadySpec, stubGenerator } from "../helpers/build-fixtures";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

import { BUILD_REQUESTED } from "../../src/codegen/build-inngest";
import { clearGenerators, registerGenerator } from "../../src/codegen/generator";
import { db } from "../../src/db";
import { buildFiles, buildJobs } from "../../src/db/schema/build-jobs";
import { inngest } from "../../src/lib/inngest/client";
import { createSession } from "../../src/lib/sessions";

/**
 * POST /api/build/start and GET /api/build/jobs/:id (phase 10), through the real app. Inngest
 * itself is not run: inngest.send is replaced. Nothing here calls a model.
 */

const META = { userAgent: "vitest", ipAddress: "127.0.0.1" };

let server: TestServer;
let sendSpy: ReturnType<typeof vi.spyOn>;

beforeAll(async () => {
  server = await startApp();
});

afterAll(async () => {
  await server.close();
});

beforeEach(async () => {
  await resetTables();
  clearGenerators();
  delete process.env.MODE_A_ENABLED;
  delete process.env.MODE_A_ALLOWLIST;
  sendSpy = vi.spyOn(inngest, "send").mockResolvedValue({ ids: ["evt"] } as never);
});

afterEach(() => {
  delete process.env.MODE_A_ENABLED;
  delete process.env.MODE_A_ALLOWLIST;
  sendSpy.mockRestore();
});

async function allowed() {
  const user = await seedUser();
  await seedGrant({ userId: user.id, amount: 100000 });
  const { token } = await createSession(user.id, META);
  process.env.MODE_A_ENABLED = "1";
  process.env.MODE_A_ALLOWLIST = [process.env.MODE_A_ALLOWLIST, user.id].filter(Boolean).join(",");
  const spec = await seedReadySpec(user.id);
  return { user, spec, headers: { authorization: `Bearer ${token}` } };
}

const start = (headers: Record<string, string>, body: object) => send(server.baseUrl, "/api/build/start", { method: "POST", headers, body });
const jobStatus = (headers: Record<string, string>, id: string) => send(server.baseUrl, `/api/build/jobs/${id}`, { headers });

describe("the switch still guards the new routes", () => {
  it("answers 404 while Mode A is off, and queues nothing", async () => {
    const user = await seedUser();
    const { token } = await createSession(user.id, META);
    const headers = { authorization: `Bearer ${token}` };
    const spec = await seedReadySpec(user.id);
    registerGenerator(stubGenerator());
    expect((await start(headers, { specId: spec.id })).status).toBe(404);
    expect((await jobStatus(headers, spec.id)).status).toBe(404);
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it("refuses someone with no credits, and queues nothing", async () => {
    const user = await seedUser();
    const { token } = await createSession(user.id, META);
    const spec = await seedReadySpec(user.id);
    process.env.MODE_A_ENABLED = "1";
    registerGenerator(stubGenerator());
    expect((await start({ authorization: `Bearer ${token}` }, { specId: spec.id })).status).toBe(402);
    expect(sendSpy).not.toHaveBeenCalled();
  });
});

describe("POST /api/build/start", () => {
  it("answers 501 while no generator exists for the target", async () => {
    const { spec, headers } = await allowed();
    const res = await start(headers, { specId: spec.id });
    expect(res.status).toBe(501);
    expect(res.json.error.code).toBe("generator_not_available");
    expect(sendSpy).not.toHaveBeenCalled();
    expect(await db.select().from(buildJobs)).toHaveLength(0);
  });

  it("queues a job and answers 202", async () => {
    registerGenerator(stubGenerator());
    const { user, spec, headers } = await allowed();
    const res = await start(headers, { specId: spec.id });
    expect(res.status).toBe(202);
    expect(res.json).toMatchObject({ success: true, status: "pending", target: "web" });
    expect(sendSpy).toHaveBeenCalledTimes(1);
    const sent = sendSpy.mock.calls[0]?.[0] as { id: string; name: string; data: { jobId: string } };
    expect(sent.name).toBe(BUILD_REQUESTED);
    expect(sent.data.jobId).toBe(res.json.jobId);
    expect(sent.id).toBe(res.json.jobId);
    const rows = await db.select().from(buildJobs).where(eq(buildJobs.userId, user.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "pending", specId: spec.id });
  });

  it("allows only one running build per person", async () => {
    registerGenerator(stubGenerator());
    const { spec, headers } = await allowed();
    expect((await start(headers, { specId: spec.id })).status).toBe(202);
    const second = await start(headers, { specId: spec.id });
    expect(second.status).toBe(409);
    expect(second.json.error.code).toBe("build_in_progress");
    expect(sendSpy).toHaveBeenCalledTimes(1);
  });

  it("refuses a target the spec cannot build, and a spec that is not yours", async () => {
    registerGenerator(stubGenerator());
    const { spec, headers } = await allowed();
    expect((await start(headers, { specId: spec.id, target: "expo" })).status).toBe(400);
    expect((await start(headers, { specId: "00000000-0000-4000-8000-000000000000" })).status).toBe(404);
    const stranger = await seedUser();
    const strangerSpec = await seedReadySpec(stranger.id);
    expect((await start(headers, { specId: strangerSpec.id })).status).toBe(404);
  });

  it("rejects a bad body", async () => {
    const { headers } = await allowed();
    expect((await start(headers, { specId: "not-a-uuid" })).status).toBe(400);
    expect((await start(headers, { specId: "00000000-0000-4000-8000-000000000000", cost: 0 })).status).toBe(400);
  });

  it("fails the job and says so when it cannot be queued", async () => {
    registerGenerator(stubGenerator());
    const { user, spec, headers } = await allowed();
    sendSpy.mockRejectedValueOnce(new Error("inngest down"));
    const res = await start(headers, { specId: spec.id });
    expect(res.status).toBe(503);
    expect(res.json.error.code).toBe("build_queue_unavailable");
    const rows = await db.select().from(buildJobs).where(eq(buildJobs.userId, user.id));
    expect(rows[0]).toMatchObject({ status: "failed", errorCode: "build_queue_unavailable" });
    // The person can try again straight away.
    expect((await start(headers, { specId: spec.id })).status).toBe(202);
  });
});

describe("GET /api/build/jobs/:id", () => {
  it("shows progress, files and the cost so far to the owner, and 404 to anyone else", async () => {
    registerGenerator(stubGenerator());
    const { user, spec, headers } = await allowed();
    const started = await start(headers, { specId: spec.id });
    const id = started.json.jobId as string;
    await db.update(buildJobs).set({ status: "running", stage: "generating", groupsTotal: 2, groupsDone: 1, inputTokens: 5, outputTokens: 6, costMicroUsd: 123_456 }).where(eq(buildJobs.id, id));
    await db.insert(buildFiles).values({ jobId: id, path: "app/page.tsx", content: "x", bytes: 1, groupKey: "home" });

    const res = await jobStatus(headers, id);
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({
      success: true,
      id,
      status: "running",
      stage: "generating",
      groupsDone: 1,
      groupsTotal: 2,
      tokens: { input: 5, output: 6 },
      costUsdUpperBound: 0.123456,
    });
    expect(res.json.files).toEqual([{ path: "app/page.tsx", bytes: 1, groupKey: "home" }]);
    expect(JSON.stringify(res.json)).not.toContain("content");

    const other = await seedUser();
    const { token } = await createSession(other.id, META);
    process.env.MODE_A_ALLOWLIST = `${user.id},${other.id}`;
    expect((await jobStatus({ authorization: `Bearer ${token}` }, id)).status).toBe(404);
    expect((await jobStatus(headers, "00000000-0000-4000-8000-000000000000")).status).toBe(404);
    expect((await jobStatus(headers, "not-a-uuid")).status).toBe(400);
  });

  it("shows the error of a failed job without internal detail", async () => {
    registerGenerator(stubGenerator());
    const { spec, headers } = await allowed();
    const id = (await start(headers, { specId: spec.id })).json.jobId as string;
    await db.update(buildJobs).set({ status: "failed", errorCode: "cost_cap_reached", errorMessage: "Stopped.", errorDetail: "secret detail" }).where(eq(buildJobs.id, id));
    const res = await jobStatus(headers, id);
    expect(res.json).toMatchObject({ success: false, status: "failed", error: { code: "cost_cap_reached", message: "Stopped." } });
    expect(JSON.stringify(res.json)).not.toContain("secret detail");
  });

  it("fails a job that has been stuck for hours when it is read", async () => {
    registerGenerator(stubGenerator());
    const { spec, headers } = await allowed();
    const id = (await start(headers, { specId: spec.id })).json.jobId as string;
    await db.update(buildJobs).set({ createdAt: new Date(Date.now() - 3 * 60 * 60 * 1000) }).where(eq(buildJobs.id, id));
    const res = await jobStatus(headers, id);
    expect(res.json).toMatchObject({ status: "failed", error: { code: "build_timed_out" } });
  });
});

describe("GET /api/build/jobs/:id/file", () => {
  it("returns one generated file of your own build, and 404 for anything else", async () => {
    registerGenerator(stubGenerator());
    const { user, spec, headers } = await allowed();
    const id = (await start(headers, { specId: spec.id })).json.jobId as string;
    await db.insert(buildFiles).values({ jobId: id, path: "app/page.tsx", content: "export default function Page() {}", bytes: 33, groupKey: "home" });
    const url = (path: string, jobId = id) => `/api/build/jobs/${jobId}/file?path=${encodeURIComponent(path)}`;

    const ok = await send(server.baseUrl, url("app/page.tsx"), { headers });
    expect(ok.status).toBe(200);
    expect(ok.json).toEqual({ success: true, path: "app/page.tsx", bytes: 33, content: "export default function Page() {}" });

    expect((await send(server.baseUrl, url("app/missing.tsx"), { headers })).status).toBe(404);
    expect((await send(server.baseUrl, `/api/build/jobs/${id}/file`, { headers })).status).toBe(400);
    expect((await send(server.baseUrl, url("app/page.tsx", "00000000-0000-4000-8000-000000000000"), { headers })).status).toBe(404);

    const other = await seedUser();
    const { token } = await createSession(other.id, META);
    process.env.MODE_A_ALLOWLIST = `${user.id},${other.id}`;
    expect((await send(server.baseUrl, url("app/page.tsx"), { headers: { authorization: `Bearer ${token}` } })).status).toBe(404);

    delete process.env.MODE_A_ENABLED;
    expect((await send(server.baseUrl, url("app/page.tsx"), { headers })).status).toBe(404);
  });
});

describe("POST /api/build/start for a mobile app (phase 14)", () => {
  it("builds the expo target of an app spec once an Expo generator exists", async () => {
    registerGenerator(stubGenerator({ target: "expo" }));
    const { user, headers } = await allowed();
    const appSpec = await seedReadySpec(user.id, "app");
    const res = await start(headers, { specId: appSpec.id });
    expect(res.status).toBe(202);
    expect(res.json).toMatchObject({ success: true, target: "expo" });
    const rows = await db.select().from(buildJobs).where(eq(buildJobs.userId, user.id));
    expect(rows[0]).toMatchObject({ target: "expo", specId: appSpec.id });
  });

  it("lets a website plus app spec pick either half, and answers 501 for a half without a generator", async () => {
    registerGenerator(stubGenerator({ target: "expo" }));
    const { user, headers } = await allowed();
    const both = await seedReadySpec(user.id, "website_app");
    const web = await start(headers, { specId: both.id });
    expect(web.status).toBe(501);
    expect(web.json.error.code).toBe("generator_not_available");
    const phone = await start(headers, { specId: both.id, target: "expo" });
    expect(phone.status).toBe(202);
    expect(phone.json.target).toBe("expo");
  });
});

