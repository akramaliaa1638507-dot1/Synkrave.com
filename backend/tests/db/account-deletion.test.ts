import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedUser } from "../helpers/testDb";
import { send, startApp, type TestServer } from "../helpers/server";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

import { db, webhookEvents } from "../../src/db";
import { hashPassword } from "../../src/lib/password";
import { createSession } from "../../src/lib/sessions";

const PASSWORD = "a-long-test-password-1";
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

describe("account deletion", () => {
  it("empties the person's stored payment events and leaves other people's", async () => {
    const user = await seedUser({ email: "leaving@example.test", passwordHash: await hashPassword(PASSWORD) });
    const { token } = await createSession(user.id, { userAgent: "vitest", ipAddress: "127.0.0.1" });
    const event = (providerEventId: string, payload: Record<string, unknown>) => ({ providerEventId, eventType: "test", payload });
    await db.insert(webhookEvents).values([
      event("by-id", { meta: { custom_data: { user_id: user.id } } }),
      event("by-email", { data: { attributes: { user_email: "Leaving@Example.test" } } }),
      event("someone-else", { data: { attributes: { user_email: "staying@example.test" } } }),
    ]);

    const res = await send(server.baseUrl, "/api/auth/me", {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}` },
      body: { password: PASSWORD },
    });
    expect(res.status).toBe(204);

    const rows = await db.select().from(webhookEvents);
    const byId = new Map(rows.map((r: any) => [r.providerEventId, r.payload]));
    expect(byId.get("by-id")).toEqual({});
    expect(byId.get("by-email")).toEqual({});
    expect(byId.get("someone-else")).not.toEqual({});
  });
});
