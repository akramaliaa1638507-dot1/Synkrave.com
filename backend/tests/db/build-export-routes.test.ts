import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedUser } from "../helpers/testDb";
import { send, startApp, type TestServer } from "../helpers/server";
import { seedReadySpec } from "../helpers/build-fixtures";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

// GitHub and Vercel are never called: these four modules are replaced by fakes.
vi.mock("../../src/lib/secret-box", () => ({ assertSecretBoxConfigured: () => undefined }));
vi.mock("../../src/lib/git-connections", () => ({ loadGitCredential: vi.fn() }));
vi.mock("../../src/lib/vercel-connections", () => ({ loadVercelCredential: vi.fn(), markVercelConnectionUsed: vi.fn(async () => undefined) }));
vi.mock("../../src/lib/github-push", () => ({ pushToGitHub: vi.fn() }));
vi.mock("../../src/lib/vercel-api", async () => {
  const actual = await vi.importActual<typeof import("../../src/lib/vercel-api")>("../../src/lib/vercel-api");
  return { ...actual, deployPreviewToVercel: vi.fn(), getVercelDeployment: vi.fn() };
});

import { db } from "../../src/db";
import { buildFiles, buildJobs } from "../../src/db/schema/build-jobs";
import { loadGitCredential } from "../../src/lib/git-connections";
import { pushToGitHub } from "../../src/lib/github-push";
import { HttpError } from "../../src/lib/http";
import { createSession } from "../../src/lib/sessions";
import { deployPreviewToVercel, getVercelDeployment } from "../../src/lib/vercel-api";
import { loadVercelCredential } from "../../src/lib/vercel-connections";

/**
 * Taking a build out of Synkrave through the real app (phase 18): ZIP, GitHub, Vercel. GitHub and Vercel are
 * fakes. Checks the gate, ownership, which builds can leave, what is handed to the providers, and the fixed
 * text on a failed build. NOT run by the assistant that wrote it (no PGlite or drizzle in its environment):
 * CI is the first run.
 */

const META = { userAgent: "vitest", ipAddress: "127.0.0.1" };
const ENV_EXAMPLE = "# Your own key.\nANTHROPIC_API_KEY=\n";
let server: TestServer;

beforeAll(async () => {
  server = await startApp();
});
afterAll(async () => {
  await server.close();
});
beforeEach(async () => {
  await resetTables();
  vi.mocked(loadGitCredential).mockReset();
  vi.mocked(loadVercelCredential).mockReset();
  vi.mocked(pushToGitHub).mockReset();
  vi.mocked(deployPreviewToVercel).mockReset();
  vi.mocked(getVercelDeployment).mockReset();
  delete process.env.MODE_A_ENABLED;
  delete process.env.MODE_A_ALLOWLIST;
});
afterEach(() => {
  delete process.env.MODE_A_ENABLED;
  delete process.env.MODE_A_ALLOWLIST;
});

async function world(overrides: { target?: string; status?: string } = {}) {
  const user = await seedUser();
  const { token } = await createSession(user.id, META);
  process.env.MODE_A_ENABLED = "1";
  process.env.MODE_A_ALLOWLIST = [process.env.MODE_A_ALLOWLIST, user.id].filter(Boolean).join(",");
  const spec = await seedReadySpec(user.id);
  const [job] = await db
    .insert(buildJobs)
    .values({ userId: user.id, specId: spec.id, target: overrides.target ?? "agent", status: overrides.status ?? "completed", model: "test-model", maxFixAttempts: 2, costCapMicroUsd: 1_500_000, groupsTotal: 1, groupsDone: 1 })
    .returning();
  if (job === undefined) throw new Error("no job");
  const files = { "app/page.tsx": "export default function Page() { return null; }\n", ".env.example": ENV_EXAMPLE, "package.json": '{ "name": "x" }\n' };
  for (const [path, content] of Object.entries(files)) {
    await db.insert(buildFiles).values({ jobId: job.id, path, content, bytes: content.length, groupKey: "home" });
  }
  return { user, job, headers: { authorization: `Bearer ${token}` } };
}

const ready = { deploymentId: "dpl_abc123", url: "https://x.vercel.app", state: "ready", ready: true, projectName: "synkrave-x" };

describe("the switch and ownership", () => {
  it("answers 404 while Mode A is off, for someone else's build, and 409 for an unfinished build", async () => {
    const { job, headers } = await world();
    delete process.env.MODE_A_ENABLED;
    expect((await send(server.baseUrl, `/api/build/jobs/${job.id}/export.zip`, { headers })).status).toBe(404);
    process.env.MODE_A_ENABLED = "1";
    const stranger = await world();
    expect((await send(server.baseUrl, `/api/build/jobs/${job.id}/export.zip`, { headers: stranger.headers })).status).toBe(404);
    const running = await world({ status: "running" });
    const res = await send(server.baseUrl, `/api/build/jobs/${running.job.id}/export.zip`, { headers: running.headers });
    expect([res.status, res.json.error.code]).toEqual([409, "job_not_ready"]);
  });
});

describe("ZIP download", () => {
  it("returns a zip with the right headers", async () => {
    const { job, headers } = await world();
    const res = await send(server.baseUrl, `/api/build/jobs/${job.id}/export.zip`, { headers });
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("application/zip");
    expect(res.headers["cache-control"]).toBe("private, no-store");
    expect(res.headers["content-disposition"]).toContain(".zip");
    expect(res.text.startsWith("PK")).toBe(true);
  });
});

describe("GitHub push", () => {
  it("refuses without a connection, then pushes the files with the marker and returns the variable list", async () => {
    const { job, headers } = await world();
    vi.mocked(loadGitCredential).mockResolvedValueOnce(null);
    const none = await send(server.baseUrl, `/api/build/jobs/${job.id}/export/github`, { method: "POST", headers, body: {} });
    expect([none.status, none.json.error.code]).toEqual([409, "github_not_connected"]);

    vi.mocked(loadGitCredential).mockResolvedValue({ credential: { token: "t" }, accountLogin: "me" } as never);
    vi.mocked(pushToGitHub).mockResolvedValueOnce({ owner: "me", repo: "r", branch: "main", repoUrl: "https://github.com/me/r", commitSha: "abc", created: true, unchanged: false });
    const res = await send(server.baseUrl, `/api/build/jobs/${job.id}/export/github`, { method: "POST", headers, body: { repo: "my-agent", visibility: "private" } });
    expect(res.status).toBe(200);
    expect(res.json.envVars).toEqual([{ name: "ANTHROPIC_API_KEY", note: "Your own key.", required: true }]);
    const call = vi.mocked(pushToGitHub).mock.calls[0]?.[0];
    expect(call?.repo).toBe("my-agent");
    expect(call?.token).toBe("t");
    expect(call?.files.map((f) => f.path)).toContain("synkrave.json");
    expect(call?.message).toBe("Export via Synkrave");
  });

  it("rejects a bad repository name", async () => {
    const { job, headers } = await world();
    const res = await send(server.baseUrl, `/api/build/jobs/${job.id}/export/github`, { method: "POST", headers, body: { repo: "../x" } });
    expect(res.status).toBe(400);
  });
});

describe("Vercel deploy", () => {
  it("refuses a mobile app before it looks at Vercel", async () => {
    const { job, headers } = await world({ target: "expo" });
    const res = await send(server.baseUrl, `/api/build/jobs/${job.id}/deploy/vercel`, { method: "POST", headers, body: {} });
    expect([res.status, res.json.error.code]).toEqual([422, "deploy_not_supported"]);
    expect(loadVercelCredential).not.toHaveBeenCalled();
  });

  it("refuses without a connection", async () => {
    const { job, headers } = await world();
    vi.mocked(loadVercelCredential).mockResolvedValueOnce(null);
    const res = await send(server.baseUrl, `/api/build/jobs/${job.id}/deploy/vercel`, { method: "POST", headers, body: {} });
    expect([res.status, res.json.error.code]).toEqual([409, "vercel_not_connected"]);
  });

  it("deploys as a production Next.js project and never sends a secret", async () => {
    const { job, headers } = await world();
    vi.mocked(loadVercelCredential).mockResolvedValue({ auth: { token: "vt" } } as never);
    vi.mocked(deployPreviewToVercel).mockResolvedValueOnce(ready as never);
    const res = await send(server.baseUrl, `/api/build/jobs/${job.id}/deploy/vercel`, { method: "POST", headers, body: {} });
    expect(res.status).toBe(200);
    expect(res.json.result.deploymentId).toBe("dpl_abc123");
    expect(res.json.envVars[0]).toMatchObject({ name: "ANTHROPIC_API_KEY", required: true });
    const call = vi.mocked(deployPreviewToVercel).mock.calls[0]?.[0];
    expect(call).toMatchObject({ framework: "nextjs", target: "production", source: "synkrave-build" });
    expect(call?.projectName.startsWith("synkrave-")).toBe(true);
    expect(JSON.stringify(call?.files)).not.toContain("sk-ant");
  });

  it("answers a failed build with fixed text that points to the Vercel build log", async () => {
    const { job, headers } = await world();
    vi.mocked(loadVercelCredential).mockResolvedValue({ auth: { token: "vt" } } as never);
    vi.mocked(deployPreviewToVercel).mockRejectedValueOnce(new HttpError(422, "vercel_deploy_failed", "x"));
    const res = await send(server.baseUrl, `/api/build/jobs/${job.id}/deploy/vercel`, { method: "POST", headers, body: {} });
    expect([res.status, res.json.error.code]).toEqual([422, "vercel_build_failed"]);
    expect(res.json.error.message).toContain("build log");
  });

  it("polls a deployment, and maps a failed one to the same fixed text", async () => {
    const { job, headers } = await world();
    vi.mocked(loadVercelCredential).mockResolvedValue({ auth: { token: "vt" } } as never);
    vi.mocked(getVercelDeployment).mockResolvedValueOnce({ deploymentId: "dpl_abc123", url: "https://x.vercel.app", state: "building", ready: false });
    const poll = await send(server.baseUrl, `/api/build/jobs/${job.id}/deploy/vercel/dpl_abc123`, { headers });
    expect([poll.status, poll.json.result.state]).toEqual([200, "building"]);
    vi.mocked(getVercelDeployment).mockRejectedValueOnce(new HttpError(422, "vercel_deploy_failed", "x"));
    const failed = await send(server.baseUrl, `/api/build/jobs/${job.id}/deploy/vercel/dpl_abc123`, { headers });
    expect([failed.status, failed.json.error.code]).toEqual([422, "vercel_build_failed"]);
  });
});
