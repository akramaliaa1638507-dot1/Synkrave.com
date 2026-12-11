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

import { haltedFailure } from "../../src/codegen/build-inngest";
import { costMicroUsd, ZERO_USAGE } from "../../src/codegen/job-cost";
import { createBuildJob } from "../../src/codegen/pipeline";
import { saveBuildSpec } from "../../src/codegen/spec-store";
import { spentLast24h } from "../../src/codegen/spend-store";
import { DEFAULT_MODEL_ID, getRunnableModel } from "../../src/config/models";
import { db } from "../../src/db";
import { buildEdits } from "../../src/db/schema/build-edits";
import { buildJobs } from "../../src/db/schema/build-jobs";
import { buildSpecs } from "../../src/db/schema/build-specs";
import { inngest } from "../../src/lib/inngest/client";
import { createSession } from "../../src/lib/sessions";

/**
 * Phase 21, part 1: the pause switch, the daily spend caps and the 24 hour spend sums, through the real
 * app and a real test database. Nothing here calls a model: every refusal happens before the paid call.
 */

const META = { userAgent: "vitest", ipAddress: "127.0.0.1" };
const ENV_KEYS = ["MODE_A_ENABLED", "MODE_A_ALLOWLIST", "MODE_A_PAUSED", "MODE_A_DAILY_USER_CAP_USD", "MODE_A_DAILY_TOTAL_CAP_USD"];
const M = 1_000_000;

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
  for (const key of ENV_KEYS) delete process.env[key];
  sendSpy = vi.spyOn(inngest, "send").mockResolvedValue({ ids: ["evt"] } as never);
});

afterEach(() => {
  for (const key of ENV_KEYS) delete process.env[key];
  sendSpy.mockRestore();
});

async function allowed() {
  const user = await seedUser();
  const { token } = await createSession(user.id, META);
  process.env.MODE_A_ENABLED = "1";
  process.env.MODE_A_ALLOWLIST = [process.env.MODE_A_ALLOWLIST, user.id].filter(Boolean).join(",");
  const spec = await seedReadySpec(user.id);
  return { user, spec, headers: { authorization: `Bearer ${token}` } };
}

const post = (headers: Record<string, string>, path: string, body: object) => send(server.baseUrl, path, { method: "POST", headers, body });

/** A finished job with a known cost, optionally made to look older than it is. */
async function seedJobCost(userId: string, specId: string, micro: number, ageMs = 0) {
  const job = await createBuildJob({ userId, specId, target: "web", model: DEFAULT_MODEL_ID });
  await db
    .update(buildJobs)
    .set({ status: "completed", costMicroUsd: micro, createdAt: new Date(Date.now() - ageMs) })
    .where(eq(buildJobs.id, job.id));
  return job;
}

describe("pause switch", () => {
  it("refuses new specs, builds and fixes with 503 and queues nothing", async () => {
    const { spec, headers } = await allowed();
    process.env.MODE_A_PAUSED = "1";

    const specRes = await post(headers, "/api/build/spec", { prompt: "A bakery website with a menu and a contact page" });
    expect(specRes.status).toBe(503);
    expect(specRes.json.error.code).toBe("mode_a_paused");

    const startRes = await post(headers, "/api/build/start", { specId: spec.id });
    expect(startRes.status).toBe(503);
    expect(startRes.json.error.code).toBe("mode_a_paused");

    const fixRes = await post(headers, `/api/build/jobs/${spec.id}/edits`, { instruction: "Make the title bigger" });
    expect(fixRes.status).toBe(503);
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it("keeps reading working while paused", async () => {
    const { spec, headers } = await allowed();
    process.env.MODE_A_PAUSED = "1";
    const res = await send(server.baseUrl, `/api/build/spec/${spec.id}`, { headers });
    expect(res.status).toBe(200);
  });

  it("still answers 404, not 503, to people outside the allowlist", async () => {
    const user = await seedUser();
    const { token } = await createSession(user.id, META);
    process.env.MODE_A_ENABLED = "1";
    process.env.MODE_A_PAUSED = "1";
    const res = await post({ authorization: `Bearer ${token}` }, "/api/build/start", { specId: "11111111-1111-4111-8111-111111111111" });
    expect(res.status).toBe(404);
  });

  it("makes a running build's next model step fail, and only while halted", () => {
    process.env.MODE_A_ENABLED = "1";
    expect(haltedFailure()).toBeUndefined();
    process.env.MODE_A_PAUSED = "1";
    expect(haltedFailure()).toMatchObject({ ok: false, skipped: false, code: "mode_a_stopped" });
    delete process.env.MODE_A_PAUSED;
    process.env.MODE_A_ENABLED = "0";
    expect(haltedFailure()).toMatchObject({ code: "mode_a_stopped" });
  });
});

describe("daily spend caps", () => {
  it("refuses a build that could take the person past their cap", async () => {
    const { user, spec, headers } = await allowed();
    process.env.MODE_A_DAILY_USER_CAP_USD = "2";
    await seedJobCost(user.id, spec.id, 1 * M);
    // Spent 1, the next build may spend up to 1.5 (the default job cap): 2.5 is over 2.
    const res = await post(headers, "/api/build/start", { specId: spec.id });
    expect(res.status).toBe(429);
    expect(res.json.error.code).toBe("daily_limit");
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it("does not count spending older than 24 hours", async () => {
    const { user, spec, headers } = await allowed();
    process.env.MODE_A_DAILY_USER_CAP_USD = "2";
    await seedJobCost(user.id, spec.id, 5 * M, 25 * 60 * 60 * 1000);
    const res = await post(headers, "/api/build/start", { specId: spec.id });
    expect(res.json.error?.code).not.toBe("daily_limit");
  });

  it("refuses everyone once all people together reach the total cap", async () => {
    const { spec, headers } = await allowed();
    const other = await seedUser();
    const otherSpec = await seedReadySpec(other.id);
    process.env.MODE_A_DAILY_TOTAL_CAP_USD = "2";
    await seedJobCost(other.id, otherSpec.id, 1.9 * M);
    const res = await post(headers, "/api/build/start", { specId: spec.id });
    expect(res.status).toBe(503);
    expect(res.json.error.code).toBe("busy_today");
  });
});

describe("spentLast24h", () => {
  it("adds builds, fixes and specs, for the person and for everyone", async () => {
    const user = await seedUser();
    const other = await seedUser();
    const spec = await seedReadySpec(user.id);
    const otherSpec = await seedReadySpec(other.id);
    const job = await seedJobCost(user.id, spec.id, 300_000);
    await seedJobCost(other.id, otherSpec.id, 700_000);
    await db.insert(buildEdits).values({
      userId: user.id,
      jobId: job.id,
      status: "rejected",
      instruction: "Bigger title",
      ops: [],
      changes: [],
      model: DEFAULT_MODEL_ID,
      costMicroUsd: 50_000,
    });
    await saveBuildSpec({ userId: user.id, kind: "website", prompt: "A bakery site", model: DEFAULT_MODEL_ID, inputTokens: 1000, outputTokens: 500 });

    const rates = getRunnableModel(DEFAULT_MODEL_ID)!.rates;
    // seedReadySpec saves specs too: count their tokens the same way the store does.
    const specRows = await db.select().from(buildSpecs);
    const specCost = (userId?: string) =>
      specRows
        .filter((r) => userId === undefined || r.userId === userId)
        .reduce((sum, r) => sum + costMicroUsd(rates, { ...ZERO_USAGE, inputTokens: r.inputTokens, outputTokens: r.outputTokens }), 0);

    const spent = await spentLast24h(user.id);
    // Rounding happens per model group in the store, so allow a micro dollar per row.
    expect(Math.abs(spent.userMicroUsd - (300_000 + 50_000 + specCost(user.id)))).toBeLessThanOrEqual(specRows.length);
    expect(Math.abs(spent.totalMicroUsd - (1_000_000 + 50_000 + specCost()))).toBeLessThanOrEqual(specRows.length);
  });
});
