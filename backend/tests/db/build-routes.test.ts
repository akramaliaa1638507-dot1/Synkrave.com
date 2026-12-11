import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedUser } from "../helpers/testDb";
import { send, startApp, type TestServer } from "../helpers/server";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

// The AI provider is never called. Each test decides what the "model" returns or throws.
vi.mock("../../src/codegen/spec-generate", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../src/codegen/spec-generate")>();
  return { ...original, generateBuildSpec: vi.fn() };
});

import { BuildSpecError, generateBuildSpec } from "../../src/codegen/spec-generate";
import { validateBuildSpec } from "../../src/codegen/spec-schema";
import { buildSpecs } from "../../src/db/schema/build-specs";
import { db } from "../../src/db";
import { createSession } from "../../src/lib/sessions";

/**
 * Mode A, phase 9, through the real app: the switch (404 when off, for everyone), the allowlist,
 * the Mode A or Mode B decision, saving of specs (also failed attempts with their tokens), and the
 * proof that Mode B's routes answer the same whether Mode A is on or off.
 */

const META = { userAgent: "vitest", ipAddress: "127.0.0.1" };
const PROMPT = "A website for a small neighbourhood bakery with a menu, an about page and a contact form.";

let server: TestServer;

beforeAll(async () => {
  server = await startApp();
});

afterAll(async () => {
  await server.close();
});

function modeA(env: { enabled: boolean; allowlist?: string }) {
  if (env.enabled) process.env.MODE_A_ENABLED = "1";
  else delete process.env.MODE_A_ENABLED;
  if (env.allowlist === undefined) delete process.env.MODE_A_ALLOWLIST;
  else process.env.MODE_A_ALLOWLIST = env.allowlist;
}

const goodSpec = () => {
  const result = validateBuildSpec("website", {
    app_name: "Flour and Salt",
    summary: "A bakery site.",
    views: [{ id: "view_home", title: "Home", purpose: "Welcome", elements: ["Hero"] }],
    data_types: [],
    features: [{ id: "feat_menu", title: "Menu", description: "Shows the menu.", view_ids: ["view_home"] }],
    style: { mood: "warm" },
    accounts: { needs_login: false },
  });
  if (!result.success) throw new Error("test spec is not valid");
  return result.spec;
};

beforeEach(async () => {
  await resetTables();
  modeA({ enabled: false });
  vi.mocked(generateBuildSpec).mockReset();
  vi.mocked(generateBuildSpec).mockResolvedValue({ kind: "website", spec: goodSpec(), inputTokens: 120, outputTokens: 340 });
});

afterEach(() => {
  modeA({ enabled: false });
});

async function signedIn(email?: string) {
  const user = await seedUser(email === undefined ? {} : { email });
  const { token } = await createSession(user.id, META);
  return { user, headers: { authorization: `Bearer ${token}` } };
}

const post = (path: string, headers: Record<string, string>, body: object) =>
  send(server.baseUrl, path, { method: "POST", headers, body });

describe("the switch", () => {
  it("answers 404 for everyone while Mode A is off, even when signed in or not signed in", async () => {
    const { headers } = await signedIn();
    for (const path of ["/api/build/route", "/api/build/spec"]) {
      expect((await post(path, headers, { prompt: PROMPT })).status).toBe(404);
      expect((await send(server.baseUrl, path, { method: "POST", body: { prompt: PROMPT } })).status).toBe(404);
    }
    expect((await send(server.baseUrl, "/api/build/spec/00000000-0000-4000-8000-000000000000", { headers })).status).toBe(404);
    expect(generateBuildSpec).not.toHaveBeenCalled();
  });

  it("answers 404 for a signed-in person who is not on the allowlist", async () => {
    const { headers } = await signedIn();
    modeA({ enabled: true, allowlist: "someone-else@example.test" });
    expect((await post("/api/build/spec", headers, { prompt: PROMPT })).status).toBe(404);
    expect((await post("/api/build/route", headers, { prompt: PROMPT })).status).toBe(404);
    expect(generateBuildSpec).not.toHaveBeenCalled();
  });

  it("is on only with the flag AND the allowlist, and still needs a sign-in", async () => {
    const { user, headers } = await signedIn("owner@example.test");
    modeA({ enabled: true, allowlist: user.id });
    expect((await send(server.baseUrl, "/api/build/route", { method: "POST", body: { prompt: PROMPT } })).status).toBe(401);
    expect((await post("/api/build/route", headers, { prompt: PROMPT })).status).toBe(200);
    modeA({ enabled: true, allowlist: "OWNER@example.test" });
    expect((await post("/api/build/route", headers, { prompt: PROMPT })).status).toBe(200);
  });
});

describe("POST /api/build/route", () => {
  it("makes Mode A the default and lists the targets", async () => {
    const { user, headers } = await signedIn();
    modeA({ enabled: true, allowlist: user.id });
    const res = await post("/api/build/route", headers, { prompt: PROMPT });
    expect(res.json).toMatchObject({ success: true, mode: "A", reason: "mode_a_default", kind: "website", targets: ["web"] });
  });

  it("sends an explicit blueprint request to Mode B", async () => {
    const { user, headers } = await signedIn();
    modeA({ enabled: true, allowlist: user.id });
    const res = await post("/api/build/route", headers, { prompt: PROMPT, mode: "blueprint" });
    expect(res.json).toMatchObject({ mode: "B", reason: "blueprint_requested", targets: [] });
  });

  it("asks when the prompt does not say what to build, and refuses extra fields and long prompts", async () => {
    const { user, headers } = await signedIn();
    modeA({ enabled: true, allowlist: user.id });
    const unclear = await post("/api/build/route", headers, { prompt: "something nice" });
    expect(unclear.json).toMatchObject({ mode: "A", reason: "kind_unclear", kind: null, targets: [] });
    expect((await post("/api/build/route", headers, { prompt: PROMPT, extra: 1 })).status).toBe(400);
    expect((await post("/api/build/route", headers, { prompt: "x".repeat(4001) })).status).toBe(400);
  });
});

describe("POST /api/build/spec", () => {
  it("makes and saves a spec, and records its tokens", async () => {
    const { user, headers } = await signedIn();
    modeA({ enabled: true, allowlist: user.id });
    const res = await post("/api/build/spec", headers, { prompt: PROMPT });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ success: true, kind: "website", targets: ["web"] });
    expect(res.json.spec).toMatchObject({ spec_version: 1, kind: "website", data_mode: "sample_data" });
    expect(vi.mocked(generateBuildSpec).mock.calls[0]?.[2]).toBe("website");

    const rows = await db.select().from(buildSpecs).where(eq(buildSpecs.userId, user.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "ready", kind: "website", inputTokens: 120, outputTokens: 340, prompt: PROMPT });
  });

  it("uses the kind the person gave over the guessed one", async () => {
    const { user, headers } = await signedIn();
    modeA({ enabled: true, allowlist: user.id });
    await post("/api/build/spec", headers, { prompt: PROMPT, kind: "app" });
    expect(vi.mocked(generateBuildSpec).mock.calls[0]?.[2]).toBe("app");
  });

  it("answers 422 when the kind is unclear, before any AI call", async () => {
    const { user, headers } = await signedIn();
    modeA({ enabled: true, allowlist: user.id });
    const res = await post("/api/build/spec", headers, { prompt: "something really nice please" });
    expect(res.status).toBe(422);
    expect(res.json.error.code).toBe("kind_unclear");
    expect(generateBuildSpec).not.toHaveBeenCalled();
  });

  it("refuses an unknown model before any AI call", async () => {
    const { user, headers } = await signedIn();
    modeA({ enabled: true, allowlist: user.id });
    const res = await post("/api/build/spec", headers, { prompt: PROMPT, model: "no-such-model" });
    expect(res.status).toBe(403);
    expect(generateBuildSpec).not.toHaveBeenCalled();
  });

  it("rejects a short prompt and extra fields", async () => {
    const { user, headers } = await signedIn();
    modeA({ enabled: true, allowlist: user.id });
    expect((await post("/api/build/spec", headers, { prompt: "bakery" })).status).toBe(400);
    expect((await post("/api/build/spec", headers, { prompt: PROMPT, cost: 0 })).status).toBe(400);
  });

  it("saves a failed attempt with the tokens it used, and answers with the failure", async () => {
    const { user, headers } = await signedIn();
    modeA({ enabled: true, allowlist: user.id });
    vi.mocked(generateBuildSpec).mockRejectedValue(
      new BuildSpecError(502, "spec_invalid_output", "The AI engine returned an unexpected spec. Try again.", { inputTokens: 50, outputTokens: 60 }),
    );
    const res = await post("/api/build/spec", headers, { prompt: PROMPT });
    expect(res.status).toBe(502);
    expect(res.json.error.code).toBe("spec_invalid_output");

    const rows = await db.select().from(buildSpecs).where(eq(buildSpecs.userId, user.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "failed", spec: null, inputTokens: 50, outputTokens: 60, errorDetail: "spec_invalid_output" });
  });
});

describe("GET /api/build/spec/:id", () => {
  it("returns your own spec, and 404 for somebody else's or an unknown one", async () => {
    const mine = await signedIn();
    const other = await signedIn();
    modeA({ enabled: true, allowlist: `${mine.user.id},${other.user.id}` });
    const made = await post("/api/build/spec", mine.headers, { prompt: PROMPT });
    const id = made.json.id as string;

    const own = await send(server.baseUrl, `/api/build/spec/${id}`, { headers: mine.headers });
    expect(own.status).toBe(200);
    expect(own.json).toMatchObject({ success: true, id, kind: "website", status: "ready", targets: ["web"] });
    expect(own.json.spec).toMatchObject({ spec_version: 1 });

    expect((await send(server.baseUrl, `/api/build/spec/${id}`, { headers: other.headers })).status).toBe(404);
    expect((await send(server.baseUrl, "/api/build/spec/00000000-0000-4000-8000-000000000000", { headers: mine.headers })).status).toBe(404);
    expect((await send(server.baseUrl, "/api/build/spec/not-a-uuid", { headers: mine.headers })).status).toBe(400);
  });
});

describe("Mode B is untouched", () => {
  it("answers the existing detect-kind and generate routes the same with Mode A off and on", async () => {
    const { user, headers } = await signedIn();
    const ask = async () => ({
      detect: await post("/api/generate/detect-kind", headers, { prompt: PROMPT }),
      noAuth: await send(server.baseUrl, "/api/generate", { method: "POST", body: { templateId: "x" } }),
      unknownTemplate: await post("/api/generate", headers, { templateId: "no-such-template" }),
    });

    const off = await ask();
    modeA({ enabled: true, allowlist: user.id });
    const on = await ask();

    expect(off.detect.status).toBe(200);
    expect(off.detect.json).toEqual({ success: true, kind: "website" });
    expect(off.noAuth.status).toBe(401);
    expect(off.unknownTemplate.status).toBe(400);
    for (const key of ["detect", "noAuth", "unknownTemplate"] as const) {
      expect(on[key].status).toBe(off[key].status);
      expect(on[key].json).toEqual(off[key].json);
    }
  });
});
