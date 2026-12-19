import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedUser } from "../helpers/testDb";
import { send, startApp, type TestServer } from "../helpers/server";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

import { createSession } from "../../src/lib/sessions";

let server: TestServer;
beforeAll(async () => {
  server = await startApp();
});
afterAll(async () => {
  await server.close();
});
beforeEach(async () => {
  await resetTables();
  delete process.env.OPENAI_API_KEY;
});

async function headers() {
  const user = await seedUser({});
  const { token } = await createSession(user.id, { userAgent: "vitest", ipAddress: "127.0.0.1" });
  return { authorization: `Bearer ${token}` };
}

const clip = { audio: "A".repeat(200), mimeType: "audio/webm;codecs=opus", language: "en-US" };

describe("POST /api/voice/transcribe", () => {
  it("says voice typing is off when no key is set", async () => {
    const res = await send(server.baseUrl, "/api/voice/transcribe", { method: "POST", headers: await headers(), body: clip });
    expect(res.status).toBe(503);
    expect(res.json.error.code).toBe("voice_unavailable");
  });

  it("refuses a format it does not know", async () => {
    const res = await send(server.baseUrl, "/api/voice/transcribe", {
      method: "POST",
      headers: await headers(),
      body: { ...clip, mimeType: "video/mp4" },
    });
    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe("unsupported_audio");
  });

  it("refuses an empty recording", async () => {
    const res = await send(server.baseUrl, "/api/voice/transcribe", {
      method: "POST",
      headers: await headers(),
      body: { ...clip, audio: "" },
    });
    expect(res.status).toBe(400);
  });
});
