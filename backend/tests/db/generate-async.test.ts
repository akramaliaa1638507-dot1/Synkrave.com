import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedGrant, seedUser } from "../helpers/testDb";
import { send, startApp, type TestServer } from "../helpers/server";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

// The AI provider is never called. Each test decides what the "model" returns or throws.
vi.mock("../../src/lib/anthropic", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../src/lib/anthropic")>();
  return { ...original, generateBlueprint: vi.fn(), generateKindBlueprint: vi.fn() };
});

import { db, FREE_TEMPLATE_ID, generationHistory, generationTokenDraws } from "../../src/db";
import { DEFAULT_MODEL_ID } from "../../src/config/models";
import { generateBlueprint } from "../../src/lib/anthropic";
import { failGeneration, runModelStep } from "../../src/lib/generation-job";
import { HttpError } from "../../src/lib/http";
import { GENERATION_REQUESTED, inngest } from "../../src/lib/inngest/client";
import { createSession } from "../../src/lib/sessions";
import { getTokenBalance } from "../../src/lib/tokenWallet";

/**
 * Async generation: POST /api/generate/start, GET /api/generate/:id/status, and the two job
 * functions the Inngest function runs (lib/generation-job.ts).
 *
 * Inngest itself is not run. inngest.send is replaced, and the job functions are called directly,
 * the way the Inngest function calls them. What these tests cannot show: that Inngest really calls
 * /api/inngest, that its signature check passes, and that two simultaneous spends are race-safe
 * (PGlite runs one connection, so a real race cannot be reproduced here).
 */

const META = { userAgent: "vitest", ipAddress: "127.0.0.1" };
const MINUTE_MS = 60_000;
const BLUEPRINT = { app_name: "Test App", schema_version: 1 };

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
  sendSpy = vi.spyOn(inngest, "send").mockResolvedValue({ ids: ["evt"] } as never);
  vi.mocked(generateBlueprint).mockResolvedValue({ blueprint: BLUEPRINT as never, inputTokens: 11, outputTokens: 22 });
});

async function signedIn(tier: "free" | "starter" | "pro" = "pro", credits = 0) {
  const user = await seedUser({ tier });
  if (credits > 0) await seedGrant({ userId: user.id, amount: credits });
  const { token } = await createSession(user.id, META);
  return { user, headers: { authorization: `Bearer ${token}` } };
}

const start = (headers: Record<string, string>, body: object) =>
  send(server.baseUrl, "/api/generate/start", { method: "POST", headers, body });

const status = (headers: Record<string, string>, id: string) =>
  send(server.baseUrl, `/api/generate/${id}/status`, { headers });

const runsOf = (userId: string) => db.select().from(generationHistory).where(eq(generationHistory.userId, userId));

const jobData = (generationId: string) => ({ generationId, modelId: DEFAULT_MODEL_ID });

describe("POST /api/generate/start", () => {
  it("answers 401 without a sign-in", async () => {
    const res = await send(server.baseUrl, "/api/generate/start", { method: "POST", body: { templateId: FREE_TEMPLATE_ID } });
    expect(res.status).toBe(401);
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it("rejects an unknown template before anything is created or spent", async () => {
    const { user, headers } = await signedIn("pro", 5);
    const res = await start(headers, { templateId: "no-such-template" });

    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe("unknown_template");
    expect(await runsOf(user.id)).toHaveLength(0);
    expect(await getTokenBalance(user.id)).toBe(5);
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it("is refused with plan_limit_reached when there are no credits, and sends no job", async () => {
    const { user, headers } = await signedIn("starter", 0);
    const res = await start(headers, { templateId: FREE_TEMPLATE_ID });

    expect(res.status).toBe(403);
    expect(res.json.error.code).toBe("plan_limit_reached");
    expect(await runsOf(user.id)).toHaveLength(0);
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it("spends one credit, creates a pending run, queues one job and does not call the model", async () => {
    const { user, headers } = await signedIn("pro", 5);
    const res = await start(headers, { templateId: FREE_TEMPLATE_ID });

    expect(res.status).toBe(202);
    expect(res.json).toMatchObject({ success: true, status: "pending", generationId: expect.any(String) });

    const [run] = await runsOf(user.id);
    expect(run).toMatchObject({ status: "pending", id: res.json.generationId });
    expect(await getTokenBalance(user.id)).toBe(4);
    expect(await db.select().from(generationTokenDraws)).toHaveLength(1);

    expect(sendSpy).toHaveBeenCalledTimes(1);
    expect(sendSpy.mock.calls[0]?.[0]).toMatchObject({
      id: res.json.generationId,
      name: GENERATION_REQUESTED,
      data: { generationId: res.json.generationId, modelId: DEFAULT_MODEL_ID },
    });
    expect(generateBlueprint).not.toHaveBeenCalled();
  });

  it("sends the kind with the job when schemaVersion 2 is asked for", async () => {
    const { headers } = await signedIn("pro", 5);
    const res = await start(headers, { templateId: FREE_TEMPLATE_ID, schemaVersion: 2 });

    expect(res.status).toBe(202);
    expect(sendSpy.mock.calls[0]?.[0]).toMatchObject({ data: { schemaVersion: 2, kind: expect.any(String) } });
  });

  it("fails the run and refunds the credit when the job cannot be queued", async () => {
    const { user, headers } = await signedIn("pro", 5);
    sendSpy.mockRejectedValueOnce(new Error("inngest is down"));

    const res = await start(headers, { templateId: FREE_TEMPLATE_ID });

    expect(res.status).toBe(503);
    expect(res.json.error.code).toBe("generation_queue_unavailable");
    expect(await getTokenBalance(user.id)).toBe(5);
    const [run] = await runsOf(user.id);
    expect(run).toMatchObject({ status: "failed", errorMessage: "Could not queue the generation." });
    const [draw] = await db.select().from(generationTokenDraws);
    expect(draw?.refundedAmount).toBe(draw?.amount);
  });

  it("answers a free account's double tap with 409 and the running generationId", async () => {
    const { user, headers } = await signedIn("free");
    const first = await start(headers, { templateId: FREE_TEMPLATE_ID });
    const second = await start(headers, { templateId: FREE_TEMPLATE_ID });

    expect(first.status).toBe(202);
    expect(second.status).toBe(409);
    expect(second.json.error.code).toBe("generation_in_progress");
    expect(second.json.generationId).toBe(first.json.generationId);
    expect(await runsOf(user.id)).toHaveLength(1);
    expect(sendSpy).toHaveBeenCalledTimes(1);
  });

  it("refuses a free account whose one run is already completed", async () => {
    const { user, headers } = await signedIn("free");
    const first = await start(headers, { templateId: FREE_TEMPLATE_ID });
    await runModelStep(jobData(first.json.generationId));

    const second = await start(headers, { templateId: FREE_TEMPLATE_ID });

    expect(second.status).toBe(403);
    expect(second.json.error.code).toBe("plan_limit_reached");
    expect(await runsOf(user.id)).toHaveLength(1);
  });
});

describe("the job functions", () => {
  it("complete the run with the blueprint and token usage", async () => {
    const { user, headers } = await signedIn("pro", 5);
    const started = await start(headers, { templateId: FREE_TEMPLATE_ID });

    const result = await runModelStep(jobData(started.json.generationId));

    expect(result).toMatchObject({ ok: true });
    const [run] = await runsOf(user.id);
    expect(run).toMatchObject({ status: "completed", inputTokens: 11, outputTokens: 22 });
    expect(await getTokenBalance(user.id)).toBe(4);
  });

  it("report a model failure without throwing, then fail and refund the run", async () => {
    const { user, headers } = await signedIn("pro", 5);
    const started = await start(headers, { templateId: FREE_TEMPLATE_ID });
    vi.mocked(generateBlueprint).mockRejectedValueOnce(
      new HttpError(502, "generation_no_output", "The AI engine didn't return a blueprint. Try again."),
    );

    const result = await runModelStep(jobData(started.json.generationId));

    expect(result).toMatchObject({
      ok: false,
      skipped: false,
      message: "The AI engine didn't return a blueprint. Try again.",
    });
    if (result.ok) throw new Error("expected a failure");

    expect(await failGeneration(started.json.generationId, result.message, result.detail)).toBe(true);
    expect(await getTokenBalance(user.id)).toBe(5);
    const [run] = await runsOf(user.id);
    expect(run).toMatchObject({ status: "failed", errorMessage: "The AI engine didn't return a blueprint. Try again." });
  });

  it("hide the message of an unexpected error", async () => {
    const { headers } = await signedIn("pro", 5);
    const started = await start(headers, { templateId: FREE_TEMPLATE_ID });
    vi.mocked(generateBlueprint).mockRejectedValueOnce(new Error("secret internal detail"));

    const result = await runModelStep(jobData(started.json.generationId));

    expect(result).toMatchObject({ ok: false, message: "The AI engine failed to generate a blueprint." });
    expect(JSON.stringify(result)).not.toContain("secret internal detail");
  });

  it("never refund twice, even if the failure step runs again", async () => {
    const { user, headers } = await signedIn("pro", 5);
    const started = await start(headers, { templateId: FREE_TEMPLATE_ID });

    expect(await failGeneration(started.json.generationId, "boom", null)).toBe(true);
    expect(await failGeneration(started.json.generationId, "boom", null)).toBe(false);

    expect(await getTokenBalance(user.id)).toBe(5);
    const [draw] = await db.select().from(generationTokenDraws);
    expect(draw?.refundedAmount).toBe(draw?.amount);
  });

  it("skip a run that is no longer pending and never call the model", async () => {
    const { user, headers } = await signedIn("pro", 5);
    const started = await start(headers, { templateId: FREE_TEMPLATE_ID });
    await failGeneration(started.json.generationId, "Timed out before the AI engine responded.", null);

    const result = await runModelStep(jobData(started.json.generationId));

    expect(result).toMatchObject({ ok: false, skipped: true });
    expect(generateBlueprint).not.toHaveBeenCalled();
    expect((await runsOf(user.id))[0]?.status).toBe("failed");
    expect(await getTokenBalance(user.id)).toBe(5);
  });

  it("reject malformed job data", async () => {
    await expect(runModelStep({ generationId: "not-a-uuid", modelId: DEFAULT_MODEL_ID })).rejects.toThrow();
  });
});

describe("GET /api/generate/:id/status", () => {
  it("answers 401 without a sign-in", async () => {
    const res = await send(server.baseUrl, "/api/generate/00000000-0000-4000-8000-000000000000/status");
    expect(res.status).toBe(401);
  });

  it("answers 404 for a malformed id and for an id that does not exist", async () => {
    const { headers } = await signedIn("pro", 5);
    expect((await status(headers, "not-a-uuid")).status).toBe(404);
    expect((await status(headers, "00000000-0000-4000-8000-000000000000")).status).toBe(404);
  });

  it("answers 404 for someone else's run", async () => {
    const owner = await signedIn("pro", 5);
    const other = await signedIn("pro", 5);
    const started = await start(owner.headers, { templateId: FREE_TEMPLATE_ID });

    const res = await status(other.headers, started.json.generationId);

    expect(res.status).toBe(404);
    expect(JSON.stringify(res.json)).not.toContain("Test App");
  });

  it("reports pending, then completed with the blueprint", async () => {
    const { headers } = await signedIn("pro", 5);
    const started = await start(headers, { templateId: FREE_TEMPLATE_ID });

    const pending = await status(headers, started.json.generationId);
    expect(pending.status).toBe(200);
    expect(pending.json).toMatchObject({ status: "pending", generationId: started.json.generationId });
    expect(pending.headers["cache-control"]).toBe("no-store");

    await runModelStep(jobData(started.json.generationId));

    const done = await status(headers, started.json.generationId);
    expect(done.status).toBe(200);
    expect(done.json).toMatchObject({
      success: true,
      status: "completed",
      generationId: started.json.generationId,
      model: DEFAULT_MODEL_ID,
      usable: expect.any(Boolean),
      blueprint: { app_name: "Test App" },
    });
  });

  it("reports failed with the stored message", async () => {
    const { headers } = await signedIn("pro", 5);
    const started = await start(headers, { templateId: FREE_TEMPLATE_ID });
    await failGeneration(started.json.generationId, "The AI engine couldn't be reached. Try again in a moment.", null);

    const res = await status(headers, started.json.generationId);

    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({
      success: false,
      status: "failed",
      message: "The AI engine couldn't be reached. Try again in a moment.",
    });
  });

  it("fails and refunds a run stuck as pending for more than 10 minutes", async () => {
    const { user, headers } = await signedIn("pro", 5);
    const started = await start(headers, { templateId: FREE_TEMPLATE_ID });
    await db
      .update(generationHistory)
      .set({ createdAt: new Date(Date.now() - 11 * MINUTE_MS) })
      .where(eq(generationHistory.id, started.json.generationId));

    const res = await status(headers, started.json.generationId);

    expect(res.json).toMatchObject({ status: "failed", message: "Timed out before the AI engine responded." });
    expect(await getTokenBalance(user.id)).toBe(5);
  });
});
