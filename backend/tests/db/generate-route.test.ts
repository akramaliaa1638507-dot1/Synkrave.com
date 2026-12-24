import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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
import { generateBlueprint, generateKindBlueprint } from "../../src/lib/anthropic";
import { HttpError } from "../../src/lib/http";
import { createSession } from "../../src/lib/sessions";
import { getTokenBalance } from "../../src/lib/tokenWallet";

/**
 * POST /api/generate (src/routes/generate.ts) through the real app: access checks, the plan
 * limit pre-check, the credit spend before the model call, the refund when the model fails,
 * and the per-user rate limit.
 */

const META = { userAgent: "vitest", ipAddress: "127.0.0.1" };
const MINUTE_MS = 60_000;

const BLUEPRINT = { app_name: "Test App", schema_version: 1 };

let server: TestServer;

beforeAll(async () => {
  server = await startApp();
});

afterAll(async () => {
  await server.close();
});

beforeEach(async () => {
  await resetTables();
  vi.mocked(generateBlueprint).mockResolvedValue({ blueprint: BLUEPRINT as never, inputTokens: 11, outputTokens: 22 });
  vi.mocked(generateKindBlueprint).mockResolvedValue({
    kind: "website",
    blueprint: { ...BLUEPRINT, schema_version: 2 } as never,
    inputTokens: 33,
    outputTokens: 44,
  });
});

async function signedIn(tier: "free" | "starter" | "pro" = "pro", credits = 0) {
  const user = await seedUser({ tier });
  if (credits > 0) await seedGrant({ userId: user.id, amount: credits });
  const { token } = await createSession(user.id, META);
  return { user, headers: { authorization: `Bearer ${token}` } };
}

const generate = (headers: Record<string, string>, body: object) =>
  send(server.baseUrl, "/api/generate", { method: "POST", headers, body });

const runsOf = (userId: string) => db.select().from(generationHistory).where(eq(generationHistory.userId, userId));

describe("access and validation", () => {
  it("answers 401 without a sign-in", async () => {
    const res = await send(server.baseUrl, "/api/generate", { method: "POST", body: { templateId: FREE_TEMPLATE_ID } });
    expect(res.status).toBe(401);
    expect(generateBlueprint).not.toHaveBeenCalled();
  });

  it("rejects an unknown template before anything is created or spent", async () => {
    const { user, headers } = await signedIn("pro", 5);
    const res = await generate(headers, { templateId: "no-such-template" });

    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe("unknown_template");
    expect(await runsOf(user.id)).toHaveLength(0);
    expect(await getTokenBalance(user.id)).toBe(5);
  });

  it("asks for a description when the template is freeform", async () => {
    const { user, headers } = await signedIn("pro", 5);
    const res = await generate(headers, { templateId: "custom" });

    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe("prompt_required");
    expect(await runsOf(user.id)).toHaveLength(0);
  });

  it("rejects a model that does not exist or is not available", async () => {
    const { user, headers } = await signedIn("pro", 5);
    const res = await generate(headers, { templateId: FREE_TEMPLATE_ID, model: "no-such-model" });

    expect(res.status).toBe(403);
    expect(res.json.error.code).toBe("model_unavailable");
    expect(await runsOf(user.id)).toHaveLength(0);
    expect(await getTokenBalance(user.id)).toBe(5);
  });

  it("does not let the free plan use a paid model", async () => {
    const { user, headers } = await signedIn("free", 0);
    const res = await generate(headers, { templateId: FREE_TEMPLATE_ID, model: "claude-opus-5.6" });

    expect(res.status).toBe(403);
    expect(res.json.error.code).toBe("model_not_on_plan");
    expect(await runsOf(user.id)).toHaveLength(0);
    expect(await getTokenBalance(user.id)).toBe(0);
  });

  it("rejects unknown fields and a wrong schemaVersion with 400", async () => {
    const { headers } = await signedIn("pro", 5);
    const extra = await generate(headers, { templateId: FREE_TEMPLATE_ID, tier: "elite" });
    const version = await generate(headers, { templateId: FREE_TEMPLATE_ID, schemaVersion: 3 });

    expect(extra.status).toBe(400);
    expect(version.status).toBe(400);
    expect(generateBlueprint).not.toHaveBeenCalled();
  });
});

describe("free account", () => {
  it("gets one blueprint and spends no credits", async () => {
    const { user, headers } = await signedIn("free");
    const res = await generate(headers, { templateId: FREE_TEMPLATE_ID });

    expect(res.status).toBe(200);
    expect(res.json.success).toBe(true);
    expect(res.json.generationId).toEqual(expect.any(String));
    expect(res.json.blueprint).toMatchObject({ app_name: "Test App" });

    const [run] = await runsOf(user.id);
    expect(run).toMatchObject({ status: "completed", inputTokens: 11, outputTokens: 22, tierAtGeneration: "free" });
    expect(await db.select().from(generationTokenDraws)).toHaveLength(0);
  });

  it("is refused a second blueprint with plan_limit_reached", async () => {
    const { user, headers } = await signedIn("free");
    await generate(headers, { templateId: FREE_TEMPLATE_ID });

    const second = await generate(headers, { templateId: FREE_TEMPLATE_ID });

    expect(second.status).toBe(403);
    expect(second.json.error.code).toBe("plan_limit_reached");
    expect(await runsOf(user.id)).toHaveLength(1);
    expect(generateBlueprint).toHaveBeenCalledTimes(1);
  });

  it("may try again after a failed run, because a failure does not use up the free blueprint", async () => {
    const { user, headers } = await signedIn("free");
    vi.mocked(generateBlueprint).mockRejectedValueOnce(
      new HttpError(502, "generation_upstream_error", "The AI engine couldn't be reached. Try again in a moment."),
    );

    const failed = await generate(headers, { templateId: FREE_TEMPLATE_ID });
    expect(failed.status).toBe(502);
    expect(failed.json.error.code).toBe("generation_upstream_error");

    const retry = await generate(headers, { templateId: FREE_TEMPLATE_ID });
    expect(retry.status).toBe(200);

    const runs = await runsOf(user.id);
    expect(runs.map((run) => run.status).sort()).toEqual(["completed", "failed"]);
  });

  it("returns a server error with a request id the user can quote", async () => {
    const { headers } = await signedIn("free");
    vi.mocked(generateBlueprint).mockRejectedValueOnce(
      new HttpError(502, "generation_upstream_error", "The AI engine couldn't be reached. Try again in a moment."),
    );

    const res = await generate(headers, { templateId: FREE_TEMPLATE_ID });

    expect(res.headers["x-request-id"]).toEqual(expect.any(String));
    expect(res.json.error.id).toBe(res.headers["x-request-id"]);
  });
});

describe("paid account", () => {
  it("spends one credit before the model call and records the draw", async () => {
    const { user, headers } = await signedIn("pro", 5);
    let balanceDuringCall: number | undefined;
    vi.mocked(generateBlueprint).mockImplementationOnce(async () => {
      balanceDuringCall = await getTokenBalance(user.id);
      return { blueprint: BLUEPRINT as never, inputTokens: 1, outputTokens: 2 };
    });

    const res = await generate(headers, { templateId: FREE_TEMPLATE_ID });

    expect(res.status).toBe(200);
    expect(balanceDuringCall).toBe(4);
    expect(await getTokenBalance(user.id)).toBe(4);
    const draws = await db.select().from(generationTokenDraws);
    expect(draws).toHaveLength(1);
    expect(draws[0]).toMatchObject({ amount: 1, refundedAmount: 0 });
  });

  it("is refused with plan_limit_reached when there are no credits, and creates no run", async () => {
    const { user, headers } = await signedIn("starter", 0);
    const res = await generate(headers, { templateId: FREE_TEMPLATE_ID });

    expect(res.status).toBe(403);
    expect(res.json.error.code).toBe("plan_limit_reached");
    expect(await runsOf(user.id)).toHaveLength(0);
    expect(generateBlueprint).not.toHaveBeenCalled();
  });

  it("does not count an expired grant as credits", async () => {
    const user = await seedUser({ tier: "pro" });
    await seedGrant({ userId: user.id, amount: 50, grantedDaysAgo: 400, expiresInDays: -35 });
    const { token } = await createSession(user.id, META);

    const res = await generate({ authorization: `Bearer ${token}` }, { templateId: FREE_TEMPLATE_ID });

    expect(res.status).toBe(403);
    expect(res.json.error.code).toBe("plan_limit_reached");
  });

  it("refunds the credit and marks the run failed when the model fails", async () => {
    const { user, headers } = await signedIn("pro", 5);
    vi.mocked(generateBlueprint).mockRejectedValueOnce(
      new HttpError(502, "generation_no_output", "The AI engine didn't return a blueprint. Try again."),
    );

    const res = await generate(headers, { templateId: FREE_TEMPLATE_ID });

    expect(res.status).toBe(502);
    expect(await getTokenBalance(user.id)).toBe(5);
    const [run] = await runsOf(user.id);
    expect(run.status).toBe("failed");
    expect(run.errorMessage).toBe("The AI engine didn't return a blueprint. Try again.");
    const [draw] = await db.select().from(generationTokenDraws);
    expect(draw.refundedAmount).toBe(draw.amount);
  });

  it("refunds for an unexpected error too, and hides its message from the user", async () => {
    const { user, headers } = await signedIn("pro", 5);
    vi.mocked(generateBlueprint).mockRejectedValueOnce(new Error("secret internal detail"));

    const res = await generate(headers, { templateId: FREE_TEMPLATE_ID });

    expect(res.status).toBe(500);
    expect(JSON.stringify(res.json)).not.toContain("secret internal detail");
    expect(await getTokenBalance(user.id)).toBe(5);
    const [run] = await runsOf(user.id);
    expect(run.errorMessage).toBe("The AI engine failed to generate a blueprint.");
  });

  it("uses the category generator and returns kind and schemaVersion when schemaVersion 2 is asked for", async () => {
    const { headers } = await signedIn("pro", 5);

    const res = await generate(headers, { templateId: FREE_TEMPLATE_ID, schemaVersion: 2 });

    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ schemaVersion: 2, kind: "website" });
    expect(generateKindBlueprint).toHaveBeenCalledTimes(1);
    expect(generateBlueprint).not.toHaveBeenCalled();
  });

  it("first fails a stuck run from earlier, refunds it, and then runs the new request", async () => {
    const { user, headers } = await signedIn("pro", 5);
    const [stuck] = await db
      .insert(generationHistory)
      .values({
        userId: user.id,
        tierAtGeneration: "pro",
        prompt: "earlier run",
        status: "pending",
        createdAt: new Date(Date.now() - 15 * MINUTE_MS),
      })
      .returning();
    const { consumeTokens } = await import("../../src/lib/tokenWallet");
    await consumeTokens(user.id, stuck.id, 1);
    expect(await getTokenBalance(user.id)).toBe(4);

    const res = await generate(headers, { templateId: FREE_TEMPLATE_ID });

    expect(res.status).toBe(200);
    const [old] = await db.select().from(generationHistory).where(eq(generationHistory.id, stuck.id));
    expect(old.status).toBe("failed");
    // 5 credits, minus 1 refunded back to 5, minus 1 for the new run.
    expect(await getTokenBalance(user.id)).toBe(4);
  });
});

describe("rate limit", () => {
  const saved = { limit: process.env.GENERATE_LIMIT, on: process.env.RATE_LIMIT_IN_TESTS };

  afterEach(() => {
    if (saved.limit === undefined) delete process.env.GENERATE_LIMIT;
    else process.env.GENERATE_LIMIT = saved.limit;
    if (saved.on === undefined) delete process.env.RATE_LIMIT_IN_TESTS;
    else process.env.RATE_LIMIT_IN_TESTS = saved.on;
  });

  it("stops a user who sends too many requests, and says when to retry", async () => {
    process.env.RATE_LIMIT_IN_TESTS = "true";
    process.env.GENERATE_LIMIT = "2";
    const { headers } = await signedIn("pro", 10);

    const first = await generate(headers, { templateId: FREE_TEMPLATE_ID });
    const second = await generate(headers, { templateId: FREE_TEMPLATE_ID });
    const third = await generate(headers, { templateId: FREE_TEMPLATE_ID });

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(third.status).toBe(429);
    expect(third.json.error.code).toBe("rate_limited");
    expect(Number(third.headers["retry-after"])).toBeGreaterThan(0);
    expect(generateBlueprint).toHaveBeenCalledTimes(2);
  });

  it("counts each user separately", async () => {
    process.env.RATE_LIMIT_IN_TESTS = "true";
    process.env.GENERATE_LIMIT = "1";
    const a = await signedIn("pro", 5);
    const b = await signedIn("pro", 5);

    expect((await generate(a.headers, { templateId: FREE_TEMPLATE_ID })).status).toBe(200);
    expect((await generate(a.headers, { templateId: FREE_TEMPLATE_ID })).status).toBe(429);
    expect((await generate(b.headers, { templateId: FREE_TEMPLATE_ID })).status).toBe(200);
  });
});
