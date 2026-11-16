import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedUser } from "../helpers/testDb";
import { send, startApp, type TestServer } from "../helpers/server";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

import { db, editProposals, projects } from "../../src/db";
import { createSession } from "../../src/lib/sessions";

/**
 * The chat edit preview routes (src/routes/projectEditPreview.ts):
 *   POST /api/projects/:id/edit/estimate, POST /api/projects/:id/edit/preview,
 *   POST /api/edit-proposals/:id/accept, POST /api/edit-proposals/:id/reject.
 *
 * Only the gates that run BEFORE the model are tested here. No test calls the AI, and each test
 * that could create a proposal checks that none was stored. The happy path needs a real model and
 * credit, so it is checked by hand (see docs/ROADMAP.md, Phase 6 step 3).
 */

const META = { userAgent: "vitest", ipAddress: "127.0.0.1" };
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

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

function websiteBlueprint(revision: number): Record<string, unknown> {
  return {
    kind: "website",
    schema_version: 2,
    revision,
    app_name: "Edit Preview Test Site",
    summary: "A tiny site used by the edit preview test.",
    pages: [{ id: "page_home", name: "Home", path: "/", title: "Home", purpose: "Landing page" }],
    sections: [{ id: "sec_hero", page_id: "page_home", type: "hero", heading: "Welcome", body: "Hello there." }],
  };
}

async function setup(tier: "free" | "pro" = "pro", status: "active" | "archived" = "active") {
  const user = await seedUser({ tier });
  const { token } = await createSession(user.id, META);
  const [project] = await db
    .insert(projects)
    .values({ userId: user.id, name: "Edit preview project", status, latestBlueprint: websiteBlueprint(1) as never })
    .returning({ id: projects.id });
  if (project === undefined) throw new Error("setup: project insert returned no row");
  const headers = { authorization: `Bearer ${token}` };
  const call = (path: string, body: object = {}) => send(server.baseUrl, path, { method: "POST", headers, body });
  return {
    user,
    project,
    call,
    preview: (body: object) => call(`/api/projects/${project.id}/edit/preview`, body),
    estimate: (body: object) => call(`/api/projects/${project.id}/edit/estimate`, body),
  };
}

async function proposalCount(projectId: string): Promise<number> {
  const rows = await db.select({ id: editProposals.id }).from(editProposals).where(eq(editProposals.projectId, projectId));
  return rows.length;
}

describe("chat edit preview routes", () => {
  it("answer 401 with no sign-in", async () => {
    for (const path of [
      `/api/projects/${UNKNOWN_ID}/edit/preview`,
      `/api/projects/${UNKNOWN_ID}/edit/estimate`,
      `/api/edit-proposals/${UNKNOWN_ID}/accept`,
      `/api/edit-proposals/${UNKNOWN_ID}/reject`,
    ]) {
      const res = await send(server.baseUrl, path, { method: "POST", body: {} });
      expect(res.status).toBe(401);
    }
  });

  it("answer 403 upgrade_required on the free plan (preview, estimate, accept)", async () => {
    const { project, preview, estimate, call } = await setup("free");
    const previewRes = await preview({ instruction: "Add a pricing page", baseRevision: 1 });
    expect(previewRes.status).toBe(403);
    expect(previewRes.json.error.code).toBe("upgrade_required");
    const estimateRes = await estimate({ instruction: "Add a pricing page" });
    expect(estimateRes.status).toBe(403);
    expect(estimateRes.json.error.code).toBe("upgrade_required");
    const acceptRes = await call(`/api/edit-proposals/${UNKNOWN_ID}/accept`);
    expect(acceptRes.status).toBe(403);
    expect(acceptRes.json.error.code).toBe("upgrade_required");
    expect(await proposalCount(project.id)).toBe(0);
  });

  it("preview answers 404 project_not_found for an id that is not a uuid", async () => {
    const { call } = await setup();
    const res = await call("/api/projects/not-a-uuid/edit/preview", { instruction: "Add a page", baseRevision: 1 });
    expect(res.status).toBe(404);
    expect(res.json.error.code).toBe("project_not_found");
  });

  it("preview answers 404 project_not_found for another person's project", async () => {
    const owner = await setup();
    const other = await setup();
    const res = await other.call(`/api/projects/${owner.project.id}/edit/preview`, { instruction: "Add a page", baseRevision: 1 });
    expect(res.status).toBe(404);
    expect(res.json.error.code).toBe("project_not_found");
    expect(await proposalCount(owner.project.id)).toBe(0);
  });

  it("preview answers 400 invalid_instruction for an empty instruction", async () => {
    const { project, preview } = await setup();
    const res = await preview({ instruction: "   ", baseRevision: 1 });
    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe("invalid_instruction");
    expect(await proposalCount(project.id)).toBe(0);
  });

  it("preview rejects an unknown field with 400", async () => {
    const { project, preview } = await setup();
    const res = await preview({ instruction: "Add a page", baseRevision: 1, extra: true });
    expect(res.status).toBe(400);
    expect(await proposalCount(project.id)).toBe(0);
  });

  it("preview answers 409 project_archived for an archived project", async () => {
    const { project, preview } = await setup("pro", "archived");
    const res = await preview({ instruction: "Add a page", baseRevision: 1 });
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe("project_archived");
    expect(await proposalCount(project.id)).toBe(0);
  });

  it("preview answers 409 revision_conflict, with the current revision, when the project moved", async () => {
    const { project, preview } = await setup();
    const res = await preview({ instruction: "Add a page", baseRevision: 2 });
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe("revision_conflict");
    expect(res.json.error.currentRevision).toBe(1);
    expect(await proposalCount(project.id)).toBe(0);
  });

  it("reject answers 404 proposal_not_found for an unknown preview and for a bad id", async () => {
    const { call } = await setup();
    const unknown = await call(`/api/edit-proposals/${UNKNOWN_ID}/reject`);
    expect(unknown.status).toBe(404);
    expect(unknown.json.error.code).toBe("proposal_not_found");
    const bad = await call("/api/edit-proposals/not-a-uuid/reject");
    expect(bad.status).toBe(404);
    expect(bad.json.error.code).toBe("proposal_not_found");
  });
});
