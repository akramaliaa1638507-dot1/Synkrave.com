import { readFileSync, readdirSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { send, startApp, type TestServer } from "../helpers/server";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

/**
 * Every API route must answer 401 without a sign-in, unless it is listed here as public.
 * A new route is picked up from the source files, so forgetting requireAuth fails this test.
 * Adding a line to PUBLIC is a security decision: say why.
 */
const PUBLIC = new Set([
  "get /health",
  "get /health/ready",
  "post /auth/register",
  "post /auth/login", "post /auth/passkey/login/options", "post /auth/passkey/login/verify",
  "post /auth/google",
  "post /auth/forgot-password",
  "post /auth/reset-password",
  "get /billing/plans",
  // Checked by signature or by CRON_SECRET instead of a session. They have their own tests or checks.
  "post /webhooks/paddle",
  "get /cron/subscription-sweep",
  "get /cron/ai-balance-alert",
]);

// Routers that routes/index.ts mounts under /admin.
const ADMIN_FILES = new Set(["admin.ts", "adminStats.ts", "adminFailures.ts", "adminBuildCosts.ts", "adminModeA.ts"]);
const ID = "00000000-0000-4000-8000-000000000000";

function listRoutes(): { method: string; path: string }[] {
  const dir = new URL("../../src/routes/", import.meta.url);
  const routes: { method: string; path: string }[] = [];
  for (const file of readdirSync(dir)) {
    const source = readFileSync(new URL(file, dir), "utf8");
    for (const match of source.matchAll(/router\.(get|post|put|patch|delete)\(\s*(["'`])(.*?)\2/g)) {
      const method = match[1]!;
      const path = (ADMIN_FILES.has(file) ? "/admin" : "") + match[3]!;
      // buildEdits.ts declares these three in a loop.
      const paths = path.includes("${action}") ? ["accept", "reject", "undo"].map((a) => path.replace("${action}", a)) : [path];
      for (const p of paths) routes.push({ method, path: p });
    }
  }
  return routes;
}

let server: TestServer;

beforeAll(async () => {
  // Switched off, Mode A answers 404 before it looks at the session. Switch it on to test the sign-in check.
  process.env.MODE_A_ENABLED = "true";
  server = await startApp();
});

afterAll(async () => {
  delete process.env.MODE_A_ENABLED;
  await server.close();
});

describe("route inventory", () => {
  const routes = listRoutes();

  it("finds the routes", () => {
    expect(routes.length).toBeGreaterThan(70);
  });

  it("answers 401 on every route that is not public", async () => {
    const open: string[] = [];
    for (const { method, path } of routes) {
      if (PUBLIC.has(`${method} ${path}`)) continue;
      const url = `/api${path.replace(":provider", "github").replace(/:\w+/g, ID)}`;
      const response = await send(server.baseUrl, url, { method: method.toUpperCase() });
      if (response.status !== 401) open.push(`${method} ${path} -> ${response.status}`);
    }
    expect(open).toEqual([]);
  });
});
