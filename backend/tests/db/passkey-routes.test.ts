import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedUser } from "../helpers/testDb";
import { send, startApp, type TestServer } from "../helpers/server";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

import { db, passkeyChallenges } from "../../src/db";

let server: TestServer;

beforeAll(async () => {
  server = await startApp();
});
afterAll(async () => {
  await server.close();
});
beforeEach(async () => {
  await resetTables();
  await db.delete(passkeyChallenges);
});

function post(path: string, body: object, origin: string | null = "https://www.synkrave.com") {
  return send(server.baseUrl, `/api${path}`, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json", ...(origin === null ? {} : { origin }) },
  });
}

describe("passkey sign-in", () => {
  it("answers only our own website", async () => {
    await seedUser();
    expect((await post("/auth/passkey/login/options", {}, null)).status).toBe(400);
    expect((await post("/auth/passkey/login/options", {}, "https://evil.example")).status).not.toBe(200);
    expect(await db.select().from(passkeyChallenges)).toHaveLength(0);
  });

  it("uses a challenge once and refuses an unknown key", async () => {
    const started = await post("/auth/passkey/login/options", {});
    expect(started.status).toBe(200);
    const [row] = await db.select().from(passkeyChallenges);
    const answer = { challengeId: row.id, response: { id: "unknown" } };
    expect((await post("/auth/passkey/login/verify", answer)).status).toBe(401);
    expect((await post("/auth/passkey/login/verify", answer)).status).toBe(400);
  });
});
