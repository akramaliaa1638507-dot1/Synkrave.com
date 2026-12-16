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

import { createBuildJob } from "../../src/codegen/pipeline";
import { DEFAULT_MODEL_ID } from "../../src/config/models";
import { db, projects } from "../../src/db";
import { createSession } from "../../src/lib/sessions";

/**
 * A signed-in stranger must not read or change another person's project or build.
 * The owner is checked first on every path, so a 404 for the stranger means something.
 */

const META = { userAgent: "vitest", ipAddress: "127.0.0.1" };
let server: TestServer;

async function signedIn() {
  const user = await seedUser({ tier: "pro" });
  const { token } = await createSession(user.id, META);
  return { user, headers: { authorization: `Bearer ${token}` } };
}

beforeAll(async () => {
  server = await startApp();
});

afterAll(async () => {
  await server.close();
});

beforeEach(async () => {
  await resetTables();
  process.env.MODE_A_ENABLED = "1";
});

afterEach(() => {
  delete process.env.MODE_A_ENABLED;
  delete process.env.MODE_A_ALLOWLIST;
});

async function seed() {
  const owner = await signedIn();
  const stranger = await signedIn();
  process.env.MODE_A_ALLOWLIST = `${owner.user.id},${stranger.user.id}`;
  const [project] = await db
    .insert(projects)
    .values({ userId: owner.user.id, name: "Owner project" })
    .returning({ id: projects.id });
  const spec = await seedReadySpec(owner.user.id);
  const job = await createBuildJob({ userId: owner.user.id, specId: spec.id, target: "web", model: DEFAULT_MODEL_ID });
  return { owner, stranger, projectId: project!.id, specId: spec.id, jobId: job.id };
}

describe("one user cannot reach another user's data", () => {
  it("answers 200 to the owner and 404 to a stranger", async () => {
    const { owner, stranger, projectId, specId, jobId } = await seed();
    const paths = [
      `/api/projects/${projectId}`,
      `/api/projects/${projectId}/edits`,
      `/api/build/spec/${specId}`,
      `/api/build/jobs/${jobId}`,
      `/api/build/jobs/${jobId}/edits`,
    ];
    for (const path of paths) {
      const own = await send(server.baseUrl, path, { headers: owner.headers });
      expect(own.status, `owner ${path}`).toBe(200);
      const other = await send(server.baseUrl, path, { headers: stranger.headers });
      expect(other.status, `stranger ${path}`).toBe(404);
    }
  });

  it("leaves lists empty for a stranger", async () => {
    const { stranger } = await seed();
    const list = await send(server.baseUrl, "/api/projects", { headers: stranger.headers });
    expect(list.status).toBe(200);
    expect(list.json.projects).toEqual([]);
    const builds = await send(server.baseUrl, "/api/build/builds", { headers: stranger.headers });
    expect(builds.status).toBe(200);
    expect(builds.json.builds).toEqual([]);
  });

  it("does not let a stranger rename a project", async () => {
    const { stranger, projectId } = await seed();
    const res = await send(server.baseUrl, `/api/projects/${projectId}`, {
      method: "PATCH",
      headers: stranger.headers,
      body: { name: "Taken over" },
    });
    expect(res.status).toBe(404);
    const [row] = await db.select({ name: projects.name }).from(projects).where(eq(projects.id, projectId));
    expect(row?.name).toBe("Owner project");
  });
});
