import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedUser } from "../helpers/testDb";
import { send, startApp, type TestServer } from "../helpers/server";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

import { db, editProposals, projects, users } from "../../src/db";
import { createSession } from "../../src/lib/sessions";

/**
 * GET /api/admin/stats counts the provider cost of previews nobody accepted
 * (generations.discardedPreviews). Accepted previews are already in generation_history, so they
 * must not be counted here, and previews older than 30 days must be left out.
 */

const META = { userAgent: "vitest", ipAddress: "127.0.0.1" };
const DAY_MS = 24 * 60 * 60 * 1000;
const USD = 1_000_000;

let server: TestServer;

beforeAll(async () => {
  server = await startApp();
});

afterAll(async () => {
  await server.close();
});

beforeEach(async () => {
  await resetTables();
});

describe("admin stats: discarded previews", () => {
  it("adds up rejected, stale, expired and lapsed-open previews, and nothing else", async () => {
    const admin = await seedUser({ tier: "pro" });
    await db.update(users).set({ role: "admin" }).where(eq(users.id, admin.id));
    const { token } = await createSession(admin.id, META);

    const makeProject = async (name: string) => {
      const [row] = await db
        .insert(projects)
        .values({ userId: admin.id, name, status: "active", latestBlueprint: { kind: "website", app_name: name, schema_version: 2 } as never })
        .returning({ id: projects.id });
      if (row === undefined) throw new Error("project insert returned no row");
      return row.id;
    };
    const projectA = await makeProject("A");
    const projectB = await makeProject("B");

    const now = Date.now();
    const add = (input: {
      projectId: string;
      status: "open" | "accepted" | "rejected" | "stale" | "expired";
      costUsd: number;
      ageDays: number;
      expiresInMs: number;
    }) =>
      db.insert(editProposals).values({
        userId: admin.id,
        projectId: input.projectId,
        baseRevision: 1,
        revision: 2,
        instruction: "test",
        model: "test-model",
        kind: "website",
        blueprint: {},
        inputTokens: 1,
        outputTokens: 1,
        costMicroUsd: input.costUsd * USD,
        credits: 1,
        status: input.status,
        createdAt: new Date(now - input.ageDays * DAY_MS),
        expiresAt: new Date(now + input.expiresInMs),
      });

    // Counted: rejected today ($1), expired 10 days ago ($2), open but past its expiry ($4).
    await add({ projectId: projectA, status: "rejected", costUsd: 1, ageDays: 0, expiresInMs: -1000 });
    await add({ projectId: projectA, status: "expired", costUsd: 2, ageDays: 10, expiresInMs: -1000 });
    await add({ projectId: projectB, status: "open", costUsd: 4, ageDays: 0, expiresInMs: -60_000 });
    // Not counted: an open preview still waiting, an accepted one, a stale-but-too-old one.
    await add({ projectId: projectA, status: "open", costUsd: 8, ageDays: 0, expiresInMs: 20 * 60_000 });
    await add({ projectId: projectA, status: "accepted", costUsd: 16, ageDays: 0, expiresInMs: -1000 });
    await add({ projectId: projectA, status: "stale", costUsd: 32, ageDays: 40, expiresInMs: -1000 });

    const res = await send(server.baseUrl, "/api/admin/stats", { headers: { authorization: `Bearer ${token}` } });
    expect(res.status).toBe(200);
    expect(res.json.generations.discardedPreviews).toEqual({ last7: 2, last30: 3, costUsd7: 5, costUsd30: 7 });
  });
});
