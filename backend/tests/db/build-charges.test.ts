import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedGrant, seedUser } from "../helpers/testDb";
import { send, startApp, type TestServer } from "../helpers/server";
import { seedReadySpec, usage } from "../helpers/build-fixtures";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

// The model is never called: callEdit is replaced by a fake.
vi.mock("../../src/codegen/edit-call", () => ({ callEdit: vi.fn() }));

import { callEdit } from "../../src/codegen/edit-call";
import type { EditCallResult } from "../../src/codegen/edit-call";
import type { EditOp } from "../../src/codegen/edit-ops";
import { creditsForMicroUsd } from "../../src/codegen/build-pricing";
import { ceilingFor, pricingFor, reconcileCharges, reserveCredits, settleBuildCharge, settleFixCharge } from "../../src/codegen/charge-store";
import { db } from "../../src/db";
import { tokenGrants } from "../../src/db/schema";
import { buildChargeDraws, buildCharges } from "../../src/db/schema/build-charges";
import { buildEdits } from "../../src/db/schema/build-edits";
import { buildFiles, buildJobs } from "../../src/db/schema/build-jobs";
import { createSession } from "../../src/lib/sessions";
import { getTokenBalance, InsufficientTokensError } from "../../src/lib/tokenWallet";

/**
 * Charging for builds and chat fixes (phase 19, part 2) against a real PostgreSQL engine (PGlite): reserving
 * credits from the oldest grants, settling to the real cost, refunding in full, doing it only once, and
 * healing a charge a request left behind. Then the chat fix route with the charging switch on. NOT run by the
 * assistant that wrote it (no PGlite or drizzle in its environment): CI is the first run. If this fails, the
 * money code is what to look at first.
 */

const META = { userAgent: "vitest", ipAddress: "127.0.0.1" };
const PAGE = 'export default function Page() {\n  return <h1>Welcome to Flour and Salt</h1>;\n}\n';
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
  for (const k of ["MODE_A_ENABLED", "MODE_A_ALLOWLIST", "MODE_A_CHARGING", "MODE_A_EDIT_COST_CAP_USD"]) delete process.env[k];
});
afterEach(() => {
  for (const k of ["MODE_A_ENABLED", "MODE_A_ALLOWLIST", "MODE_A_CHARGING", "MODE_A_EDIT_COST_CAP_USD"]) delete process.env[k];
});

const PRICING = pricingFor("pro");

async function jobFor(userId: string, over: { status?: string; cost?: number } = {}) {
  const spec = await seedReadySpec(userId);
  const [job] = await db
    .insert(buildJobs)
    .values({ userId, specId: spec.id, target: "web", status: over.status ?? "running", model: "test-model", maxFixAttempts: 2, costCapMicroUsd: 1_500_000, groupsTotal: 1, groupsDone: 1, costMicroUsd: over.cost ?? 0 })
    .returning();
  if (job === undefined) throw new Error("no job");
  return job;
}

const grantRow = async (id: string) => (await db.select().from(tokenGrants).where(eq(tokenGrants.id, id)))[0];
const chargeOf = async (jobId: string) => (await db.select().from(buildCharges).where(eq(buildCharges.jobId, jobId)))[0];

describe("reserveCredits", () => {
  it("takes from the oldest grants first and records where every credit came from", async () => {
    const user = await seedUser({ tier: "pro" });
    const old = await seedGrant({ userId: user.id, amount: 30, grantedDaysAgo: 5 });
    const fresh = await seedGrant({ userId: user.id, amount: 50 });
    const job = await jobFor(user.id);
    const charge = await reserveCredits({ userId: user.id, jobId: job.id, kind: "build", credits: 40, pricing: PRICING });
    expect(charge).toMatchObject({ status: "reserved", reservedCredits: 40, chargedCredits: null });
    expect((await grantRow(old.id))?.remaining).toBe(0);
    expect((await grantRow(fresh.id))?.remaining).toBe(40);
    const draws = await db.select().from(buildChargeDraws).where(eq(buildChargeDraws.chargeId, charge.id));
    expect(draws.map((d) => [d.grantId, d.amount]).sort()).toEqual([[old.id, 30], [fresh.id, 10]].sort());
    expect(await getTokenBalance(user.id)).toBe(40);
  });

  it("takes nothing and records nothing when there are not enough credits", async () => {
    const user = await seedUser({ tier: "pro" });
    const grant = await seedGrant({ userId: user.id, amount: 10 });
    const job = await jobFor(user.id);
    await expect(reserveCredits({ userId: user.id, jobId: job.id, kind: "build", credits: 20, pricing: PRICING })).rejects.toBeInstanceOf(InsufficientTokensError);
    expect((await grantRow(grant.id))?.remaining).toBe(10);
    expect(await chargeOf(job.id)).toBeUndefined();
  });

  it("does not let one build be charged twice", async () => {
    const user = await seedUser({ tier: "pro" });
    await seedGrant({ userId: user.id, amount: 100 });
    const job = await jobFor(user.id);
    await reserveCredits({ userId: user.id, jobId: job.id, kind: "build", credits: 10, pricing: PRICING });
    await expect(reserveCredits({ userId: user.id, jobId: job.id, kind: "build", credits: 10, pricing: PRICING })).rejects.toBeDefined();
    expect(await getTokenBalance(user.id)).toBe(90);
  });
});

describe("settleBuildCharge", () => {
  it("keeps the real cost of a completed build, returns the rest, and does it only once", async () => {
    const user = await seedUser({ tier: "pro" });
    await seedGrant({ userId: user.id, amount: 100000 });
    const job = await jobFor(user.id);
    const reserved = ceilingFor("build", PRICING);
    await reserveCredits({ userId: user.id, jobId: job.id, kind: "build", credits: reserved, pricing: PRICING });
    expect(await settleBuildCharge(job.id)).toBe(false);
    expect((await chargeOf(job.id))?.status).toBe("reserved");

    await db.update(buildJobs).set({ status: "completed", costMicroUsd: 300_000 }).where(eq(buildJobs.id, job.id));
    const expected = Math.min(reserved, creditsForMicroUsd(300_000, PRICING));
    expect(await settleBuildCharge(job.id)).toBe(true);
    expect(await chargeOf(job.id)).toMatchObject({ status: "settled", chargedCredits: expected });
    expect(await getTokenBalance(user.id)).toBe(100000 - expected);
    expect(await settleBuildCharge(job.id)).toBe(false);
    expect(await getTokenBalance(user.id)).toBe(100000 - expected);
  });

  it("gives every credit back to the same grants when the build failed, and extends them by a week", async () => {
    const user = await seedUser({ tier: "pro" });
    const old = await seedGrant({ userId: user.id, amount: 5, grantedDaysAgo: 3, expiresInDays: 10 });
    const fresh = await seedGrant({ userId: user.id, amount: 100000, expiresInDays: 10 });
    const job = await jobFor(user.id);
    const reserved = ceilingFor("build", PRICING);
    await reserveCredits({ userId: user.id, jobId: job.id, kind: "build", credits: reserved, pricing: PRICING });
    await db.update(buildJobs).set({ status: "failed", costMicroUsd: 500_000 }).where(eq(buildJobs.id, job.id));
    expect(await settleBuildCharge(job.id)).toBe(true);
    expect(await chargeOf(job.id)).toMatchObject({ status: "refunded", chargedCredits: 0 });
    expect((await grantRow(old.id))?.remaining).toBe(5);
    expect((await grantRow(fresh.id))?.remaining).toBe(100000);
    const expiry = (await grantRow(fresh.id))?.expiresAt as Date;
    expect(expiry.getTime()).toBeGreaterThan(Date.now() + 16 * 86_400_000);
    expect(await settleBuildCharge(job.id)).toBe(false);
    expect(await getTokenBalance(user.id)).toBe(100005);
  });

  it("does not extend a grant for credits that were only unused reserve", async () => {
    const user = await seedUser({ tier: "pro" });
    const grant = await seedGrant({ userId: user.id, amount: 100000, expiresInDays: 10 });
    const before = (await grantRow(grant.id))?.expiresAt as Date;
    const job = await jobFor(user.id);
    await reserveCredits({ userId: user.id, jobId: job.id, kind: "build", credits: ceilingFor("build", PRICING), pricing: PRICING });
    await db.update(buildJobs).set({ status: "completed", costMicroUsd: 1 }).where(eq(buildJobs.id, job.id));
    await settleBuildCharge(job.id);
    expect(((await grantRow(grant.id))?.expiresAt as Date).getTime()).toBe(before.getTime());
  });

  it("does nothing for a build that was never charged", async () => {
    const user = await seedUser({ tier: "pro" });
    const job = await jobFor(user.id, { status: "completed" });
    expect(await settleBuildCharge(job.id)).toBe(false);
  });
});

describe("settleFixCharge and reconcileCharges", () => {
  it("keeps the cost of a completed fix and refunds a failed one", async () => {
    const user = await seedUser({ tier: "pro" });
    await seedGrant({ userId: user.id, amount: 100000 });
    const job = await jobFor(user.id, { status: "completed" });
    const ceiling = ceilingFor("fix", PRICING);
    const a = await reserveCredits({ userId: user.id, jobId: job.id, kind: "fix", credits: ceiling, pricing: PRICING });
    const b = await reserveCredits({ userId: user.id, jobId: job.id, kind: "fix", credits: ceiling, pricing: PRICING });
    expect(await settleFixCharge(a.id, "completed", 30_000)).toBe(true);
    expect(await settleFixCharge(b.id, "failed", 30_000)).toBe(true);
    const kept = Math.min(ceiling, creditsForMicroUsd(30_000, PRICING));
    expect(await getTokenBalance(user.id)).toBe(100000 - kept);
    expect(await settleFixCharge(a.id, "completed", 30_000)).toBe(false);
  });

  it("settles an ended build and refunds a fix whose request died, for that person only", async () => {
    const user = await seedUser({ tier: "pro" });
    const other = await seedUser({ tier: "pro" });
    await seedGrant({ userId: user.id, amount: 100000 });
    await seedGrant({ userId: other.id, amount: 100000 });
    const ended = await jobFor(user.id);
    await reserveCredits({ userId: user.id, jobId: ended.id, kind: "build", credits: ceilingFor("build", PRICING), pricing: PRICING });
    await db.update(buildJobs).set({ status: "failed" }).where(eq(buildJobs.id, ended.id));
    const fixJob = await jobFor(user.id, { status: "completed" });
    const stale = await reserveCredits({ userId: user.id, jobId: fixJob.id, kind: "fix", credits: ceilingFor("fix", PRICING), pricing: PRICING });
    await db.update(buildCharges).set({ createdAt: new Date(Date.now() - 60 * 60 * 1000) }).where(eq(buildCharges.id, stale.id));
    const fresh = await reserveCredits({ userId: user.id, jobId: fixJob.id, kind: "fix", credits: ceilingFor("fix", PRICING), pricing: PRICING });
    const otherJob = await jobFor(other.id, { status: "completed" });
    await reserveCredits({ userId: other.id, jobId: otherJob.id, kind: "build", credits: 10, pricing: PRICING });

    expect(await reconcileCharges(user.id)).toBe(2);
    expect((await chargeOf(ended.id))?.status).toBe("refunded");
    expect((await db.select().from(buildCharges).where(eq(buildCharges.id, stale.id)))[0]?.status).toBe("refunded");
    expect((await db.select().from(buildCharges).where(eq(buildCharges.id, fresh.id)))[0]?.status).toBe("reserved");
    expect((await chargeOf(otherJob.id))?.status).toBe("reserved");
  });
});

// ---------------------------------------------------------------------------------------------
// The chat fix route with charging switched on
// ---------------------------------------------------------------------------------------------

async function world(credits: number) {
  const user = await seedUser({ tier: "pro" });
  if (credits > 0) await seedGrant({ userId: user.id, amount: credits });
  const { token } = await createSession(user.id, META);
  process.env.MODE_A_ENABLED = "1";
  process.env.MODE_A_ALLOWLIST = user.id;
  const job = await jobFor(user.id, { status: "completed" });
  await db.insert(buildFiles).values({ jobId: job.id, path: "app/page.tsx", content: PAGE, bytes: PAGE.length, groupKey: "home" });
  return { user, job, headers: { authorization: `Bearer ${token}` } };
}

const op: EditOp = { op: "replace", path: "app/page.tsx", find: "Welcome to", replace: "Hello from" };
const reply = (u = usage(1000, 200)): EditCallResult => ({ summary: "Changed it.", note: undefined, ops: [op], usage: u });
const propose = (headers: Record<string, string>, jobId: string) => send(server.baseUrl, `/api/build/jobs/${jobId}/edits`, { method: "POST", headers, body: { instruction: "Change the heading" } });

describe("a chat fix with MODE_A_CHARGING on", () => {
  it("costs nothing while charging is off", async () => {
    const { user, job, headers } = await world(100000);
    fakeCall.mockResolvedValueOnce(reply());
    expect((await propose(headers, job.id)).status).toBe(201);
    expect(await getTokenBalance(user.id)).toBe(100000);
    expect(await db.select().from(buildCharges)).toHaveLength(0);
  });

  it("refuses to start without enough credits, before any paid call", async () => {
    process.env.MODE_A_CHARGING = "1";
    const { job, headers } = await world(0);
    const res = await propose(headers, job.id);
    expect([res.status, res.json.error.code]).toEqual([402, "insufficient_credits"]);
    expect(fakeCall).not.toHaveBeenCalled();
  });

  it("keeps the real cost of a proposal and gives back the rest of the reserve", async () => {
    process.env.MODE_A_CHARGING = "1";
    const { user, job, headers } = await world(100000);
    fakeCall.mockResolvedValueOnce(reply());
    const res = await propose(headers, job.id);
    expect(res.status).toBe(201);
    const [edit] = await db.select().from(buildEdits);
    const expected = Math.min(ceilingFor("fix", PRICING), creditsForMicroUsd(Number(edit?.costMicroUsd), PRICING));
    const [charge] = await db.select().from(buildCharges);
    expect(charge).toMatchObject({ kind: "fix", status: "settled", chargedCredits: expected });
    expect(await getTokenBalance(user.id)).toBe(100000 - expected);
  });

  it("refunds an attempt that gave nothing usable", async () => {
    process.env.MODE_A_CHARGING = "1";
    const { user, job, headers } = await world(100000);
    fakeCall.mockRejectedValueOnce(Object.assign(new Error("The AI engine couldn't be reached."), { status: 502, code: "edit_upstream_error", usage: usage(300, 10) }));
    const res = await propose(headers, job.id);
    expect(res.status).toBe(502);
    const [charge] = await db.select().from(buildCharges);
    expect(charge).toMatchObject({ status: "refunded", chargedCredits: 0 });
    expect(await getTokenBalance(user.id)).toBe(100000);
  });
});
