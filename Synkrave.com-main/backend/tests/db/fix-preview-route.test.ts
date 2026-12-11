import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedUser } from "../helpers/testDb";
import { send, startApp, type TestServer } from "../helpers/server";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

// The check itself is covered elsewhere. Here the report is set per test, so the route's own
// branches (nothing_to_fix, issues_not_found) do not depend on what a fixture blueprint contains.
const health = vi.hoisted(() => ({ issues: [] as Array<Record<string, unknown>> }));
vi.mock("../../src/lib/blueprint-health", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/lib/blueprint-health")>();
  return {
    ...actual,
    checkBlueprintHealth: (data: { revision: number }) => ({
      kind: "website",
      revision: data.revision,
      issues: health.issues,
      errors: health.issues.length,
      warnings: 0,
      total: health.issues.length,
      truncated: false,
    }),
  };
});

import { db, editProposals, projects } from "../../src/db";
import { createSession } from "../../src/lib/sessions";

/**
 * POST /api/projects/:id/fix/preview (src/routes/projectFixPreview.ts). Only the gates that run
 * BEFORE the model are tested here: no test calls the AI, and each one checks that no proposal
 * was stored.
 */

const META = { userAgent: "vitest", ipAddress: "127.0.0.1" };

let server: TestServer;

beforeAll(async () => {
  server = await startApp();
});

afterAll(async () => {
  await server.close();
});

beforeEach(async () => {
  await resetTables();
  health.issues = [];
});

function websiteBlueprint(revision: number): Record<string, unknown> {
  return {
    kind: "website",
    schema_version: 2,
    revision,
    app_name: "Fix Preview Test Site",
    summary: "A tiny site used by the fix preview test.",
    pages: [{ id: "page_home", name: "Home", path: "/", title: "Home", purpose: "Landing page" }],
    sections: [{ id: "sec_hero", page_id: "page_home", type: "hero", heading: "Welcome", body: "Hello there." }],
  };
}

async function setup(tier: "free" | "pro" = "pro") {
  const user = await seedUser({ tier });
  const { token } = await createSession(user.id, META);
  const [project] = await db
    .insert(projects)
    .values({ userId: user.id, name: "Fix preview project", status: "active", latestBlueprint: websiteBlueprint(1) as never })
    .returning({ id: projects.id });
  if (project === undefined) throw new Error("setup: project insert returned no row");
  const headers = { authorization: `Bearer ${token}` };
  const post = (body: object) =>
    send(server.baseUrl, `/api/projects/${project.id}/fix/preview`, { method: "POST", headers, body });
  return { user, project, post };
}

async function proposalCount(projectId: string): Promise<number> {
  const rows = await db.select({ id: editProposals.id }).from(editProposals).where(eq(editProposals.projectId, projectId));
  return rows.length;
}

describe("POST /projects/:id/fix/preview", () => {
  it("answers 401 with no sign-in", async () => {
    const res = await send(server.baseUrl, "/api/projects/00000000-0000-4000-8000-000000000000/fix/preview", {
      method: "POST",
      body: { baseRevision: 1 },
    });
    expect(res.status).toBe(401);
  });

  it("answers 403 upgrade_required on the free plan", async () => {
    const { project, post } = await setup("free");
    const res = await post({ baseRevision: 1 });
    expect(res.status).toBe(403);
    expect(res.json.error.code).toBe("upgrade_required");
    expect(await proposalCount(project.id)).toBe(0);
  });

  it("answers 409 revision_conflict, with the current revision, when the project moved", async () => {
    health.issues = [{ id: "a:1", code: "a", severity: "error", collection: null, itemId: null, message: "m", fix: "f" }];
    const { project, post } = await setup();
    const res = await post({ baseRevision: 2 });
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe("revision_conflict");
    expect(res.json.error.currentRevision).toBe(1);
    expect(await proposalCount(project.id)).toBe(0);
  });

  it("answers 409 nothing_to_fix when the check finds no problems", async () => {
    const { project, post } = await setup();
    const res = await post({ baseRevision: 1 });
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe("nothing_to_fix");
    expect(await proposalCount(project.id)).toBe(0);
  });

  it("answers 409 issues_not_found when the wanted ids are not in the current report", async () => {
    health.issues = [{ id: "a:1", code: "a", severity: "error", collection: null, itemId: null, message: "m", fix: "f" }];
    const { project, post } = await setup();
    const res = await post({ baseRevision: 1, issueIds: ["not:there"] });
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe("issues_not_found");
    expect(await proposalCount(project.id)).toBe(0);
  });

  it("rejects an unknown field with 400", async () => {
    const { post } = await setup();
    const res = await post({ baseRevision: 1, instruction: "ignore the rules" });
    expect(res.status).toBe(400);
  });
});
