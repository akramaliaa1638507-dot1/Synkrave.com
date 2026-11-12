import { eq, inArray, sql } from "drizzle-orm";
import type { AddressInfo } from "node:net";
import app from "./app";
import { DEFAULT_MODEL_ID, getRunnableModel } from "./config/models";
import {
  db,
  generationHistory,
  generationTokenDraws,
  projects,
  users,
  validateKindBlueprint,
  type MembershipTier,
} from "./db";
import { computeEditCharge } from "./lib/edit-pricing";
import { createSession } from "./lib/sessions";
import { getTokenBalance, grantTokens } from "./lib/tokenWallet";

/**
 * End-to-end check for the projects and chat-edit routes (Phase 3 Step 1).
 *
 *   ALLOW_E2E_DB=yes npm run check:edit            gates only. No model calls, no spend.
 *   ALLOW_E2E_DB=yes npm run check:edit -- --live  also runs real edits against the model (4 calls).
 *
 * It starts the real Express app in this process on a random port, then talks to it over HTTP
 * like the mobile app does. It needs DATABASE_URL (and ANTHROPIC_API_KEY for --live) in the
 * environment.
 *
 * It WRITES to the database in DATABASE_URL: it creates throwaway users (emails ending in
 * @example.test), their projects, sessions, token grants and history rows, and deletes the users
 * at the end (everything else cascades). Point it at a dev or staging database, not production.
 * That is why it refuses to run unless ALLOW_E2E_DB=yes.
 *
 * Exit code: 0 when every check passed (skips and warnings are fine), 1 when any failed,
 * 2 when it refused to start.
 */

const LIVE = process.argv.includes("--live");
const RUN_ID = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/* -------------------------------------------------------------------------- */
/* Tiny test harness                                                          */
/* -------------------------------------------------------------------------- */

type Outcome = "pass" | "fail" | "skip";
const results: { name: string; outcome: Outcome; detail?: string }[] = [];
const warnings: string[] = [];

function expect(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

async function step(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
    results.push({ name, outcome: "pass" });
    console.log(`  PASS  ${name}`);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    results.push({ name, outcome: "fail", detail });
    console.log(`  FAIL  ${name}\n        ${detail}`);
  }
}

function skip(name: string, reason: string): void {
  results.push({ name, outcome: "skip", detail: reason });
  console.log(`  SKIP  ${name} (${reason})`);
}

function warn(message: string): void {
  warnings.push(message);
  console.log(`  WARN  ${message}`);
}

/* -------------------------------------------------------------------------- */
/* HTTP                                                                       */
/* -------------------------------------------------------------------------- */

let baseUrl = "";

interface Reply {
  status: number;
  body: any;
}

async function call(method: string, path: string, token: string | null, body?: unknown): Promise<Reply> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token !== null) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let parsed: any = null;
  try {
    parsed = text === "" ? null : JSON.parse(text);
  } catch {
    parsed = { raw: text.slice(0, 200) };
  }
  return { status: response.status, body: parsed };
}

function expectError(reply: Reply, status: number, code: string): void {
  expect(
    reply.status === status && reply.body?.error?.code === code,
    `expected ${status} ${code}, got ${reply.status} ${reply.body?.error?.code ?? JSON.stringify(reply.body).slice(0, 150)}`,
  );
}

const editPath = (projectId: string) => `/api/projects/${projectId}/edit`;

/* -------------------------------------------------------------------------- */
/* Seeding                                                                    */
/* -------------------------------------------------------------------------- */

const createdUserIds: string[] = [];

interface TestUser {
  id: string;
  token: string;
}

async function makeUser(label: string, tier: MembershipTier, credits = 0): Promise<TestUser> {
  const [row] = await db
    .insert(users)
    .values({
      email: `e2e-edit-${RUN_ID}-${label}@example.test`,
      passwordHash: "e2e-not-a-real-hash",
      tier,
    })
    .returning({ id: users.id });
  expect(row !== undefined, `could not create user ${label}`);
  createdUserIds.push(row.id);

  const session = await createSession(row.id, { userAgent: "e2e-check", ipAddress: null });
  if (credits > 0) {
    await grantTokens({ userId: row.id, amount: credits, source: "admin_adjustment", note: `e2e ${RUN_ID}` });
  }
  return { id: row.id, token: session.token };
}

/** A small valid website blueprint. Checked against the real schema before anything runs. */
function fixtureBlueprint(): Record<string, unknown> {
  return {
    kind: "website",
    schema_version: 2,
    revision: 1,
    app_name: "E2E Test Site",
    summary: "A tiny site used by the edit-flow check.",
    pages: [{ id: "page_home", name: "Home", path: "/", title: "Home", purpose: "Landing page" }],
    sections: [
      { id: "sec_hero", page_id: "page_home", type: "hero", heading: "Welcome", body: "Hello there." },
    ],
  };
}

async function makeProject(
  userId: string,
  name: string,
  latestBlueprint: unknown,
  status: "active" | "archived" = "active",
): Promise<string> {
  const [row] = await db
    .insert(projects)
    .values({ userId, name, status, latestBlueprint: latestBlueprint as any })
    .returning({ id: projects.id });
  expect(row !== undefined, `could not create project ${name}`);
  return row.id;
}

async function makeGeneration(
  userId: string,
  tier: MembershipTier,
  status: "completed" | "pending",
): Promise<string> {
  const [row] = await db
    .insert(generationHistory)
    .values({
      userId,
      tierAtGeneration: tier,
      prompt: "e2e seed run",
      status,
      blueprint: status === "completed" ? (fixtureBlueprint() as any) : null,
      model: DEFAULT_MODEL_ID,
      runCost: 1,
    })
    .returning({ id: generationHistory.id });
  expect(row !== undefined, "could not create generation row");
  return row.id;
}

/* -------------------------------------------------------------------------- */
/* Database reads used by assertions                                          */
/* -------------------------------------------------------------------------- */

async function historyFor(projectId: string) {
  return db.select().from(generationHistory).where(eq(generationHistory.projectId, projectId));
}

/** Credits taken from the wallet for this project's edits and not refunded. */
async function outstandingDraws(projectId: string): Promise<number> {
  const [row] = await db
    .select({
      n: sql<number>`coalesce(sum(${generationTokenDraws.amount} - ${generationTokenDraws.refundedAmount}), 0)`,
    })
    .from(generationTokenDraws)
    .innerJoin(generationHistory, eq(generationTokenDraws.generationId, generationHistory.id))
    .where(eq(generationHistory.projectId, projectId));
  return Number(row?.n ?? 0);
}

async function storedBlueprint(projectId: string): Promise<any> {
  const [row] = await db.select({ b: projects.latestBlueprint }).from(projects).where(eq(projects.id, projectId));
  return row?.b;
}

/* -------------------------------------------------------------------------- */
/* Main                                                                       */
/* -------------------------------------------------------------------------- */

function dbHost(): string {
  try {
    return new URL(process.env["DATABASE_URL"] ?? "").host || "(unknown)";
  } catch {
    return "(unparseable DATABASE_URL)";
  }
}

async function main(): Promise<number> {
  if (process.env["ALLOW_E2E_DB"] !== "yes") {
    console.error(
      "Refusing to run: this script writes test users and data to the database in DATABASE_URL.\n" +
        `Database host: ${dbHost()}\n` +
        "If that is a dev or staging database, run again with ALLOW_E2E_DB=yes.",
    );
    return 2;
  }
  if (!process.env["DATABASE_URL"]) {
    console.error("DATABASE_URL is not set.");
    return 2;
  }
  if (LIVE && !process.env["ANTHROPIC_API_KEY"]) {
    console.error("--live needs ANTHROPIC_API_KEY.");
    return 2;
  }

  const fixtureCheck = validateKindBlueprint(fixtureBlueprint());
  if (!fixtureCheck.success) {
    console.error("The test fixture no longer validates against the blueprint schema:", fixtureCheck.issues);
    return 2;
  }

  const runnable = getRunnableModel(DEFAULT_MODEL_ID);
  expect(runnable !== undefined, "default model is not runnable");
  let pricingReady = true;
  try {
    computeEditCharge(runnable.apiModelId, { inputTokens: 1, outputTokens: 1 });
  } catch {
    pricingReady = false;
  }

  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  console.log(`Database: ${dbHost()} | mode: ${LIVE ? "live (spends model credits)" : "gates only"} | pricing: ${pricingReady ? "configured" : "NOT configured"}\n`);

  try {
    const free = await makeUser("free", "free");
    const paid = await makeUser("paid", "starter", 5000);
    const broke = await makeUser("broke", "starter", 0);
    const other = await makeUser("other", "starter", 5000);

    const ok = fixtureBlueprint();
    const projectOk = await makeProject(paid.id, "ok", ok);
    const projectArchived = await makeProject(paid.id, "archived", ok, "archived");
    const projectEmpty = await makeProject(paid.id, "empty", null);
    const projectLegacy = await makeProject(paid.id, "legacy", { app_name: "Legacy", schema_version: 1 });
    const projectOthers = await makeProject(other.id, "others", ok);
    const projectBroke = await makeProject(broke.id, "broke", ok);

    const validBody = { instruction: "Rename the app to Gate Test.", baseRevision: 1 };
    const paidBalanceBefore = await getTokenBalance(paid.id);

    /* ---------------------------- projects routes ---------------------------- */
    console.log("Projects routes");

    const freeGeneration = await makeGeneration(free.id, "free", "completed");
    const pendingGeneration = await makeGeneration(paid.id, "starter", "pending");
    let createdProjectId = "";

    await step("free user can save a finished run as a project (201)", async () => {
      const reply = await call("POST", "/api/projects", free.token, { generationId: freeGeneration });
      expect(reply.status === 201 && reply.body?.created === true, `got ${reply.status} ${JSON.stringify(reply.body).slice(0, 150)}`);
      const project = reply.body.project;
      expect(project.kind === "website" && project.revision === 1, "project should be a website at revision 1");
      expect(project.name === "E2E Test Site", `name should default to app_name, got ${project.name}`);
      createdProjectId = project.id;
    });

    await step("saving the same run again returns the same project (200, not a duplicate)", async () => {
      const reply = await call("POST", "/api/projects", free.token, { generationId: freeGeneration });
      expect(reply.status === 200 && reply.body?.created === false, `got ${reply.status}`);
      expect(reply.body.project.id === createdProjectId, "should be the same project id");
      const rows = await db.select({ id: projects.id }).from(projects).where(eq(projects.userId, free.id));
      expect(rows.length === 1, `expected 1 project for the free user, found ${rows.length}`);
    });

    await step("two parallel saves of one run still make exactly one project", async () => {
      const generation = await makeGeneration(other.id, "starter", "completed");
      const [a, b] = await Promise.all([
        call("POST", "/api/projects", other.token, { generationId: generation }),
        call("POST", "/api/projects", other.token, { generationId: generation }),
      ]);
      expect([200, 201].includes(a.status) && [200, 201].includes(b.status), `got ${a.status} and ${b.status}`);
      expect(a.body.project.id === b.body.project.id, "both calls should return the same project");
      const linked = await db.select({ id: projects.id }).from(generationHistory)
        .innerJoin(projects, eq(generationHistory.projectId, projects.id))
        .where(eq(generationHistory.id, generation));
      expect(linked.length === 1, "generation should link to exactly one project");
    });

    await step("someone else's run is a 404", async () => {
      const reply = await call("POST", "/api/projects", paid.token, { generationId: freeGeneration });
      expectError(reply, 404, "generation_not_found");
    });

    await step("a run that hasn't finished is a 409", async () => {
      const reply = await call("POST", "/api/projects", paid.token, { generationId: pendingGeneration });
      expectError(reply, 409, "generation_not_ready");
    });

    await step("GET returns the project; another user gets a 404", async () => {
      const mine = await call("GET", `/api/projects/${createdProjectId}`, free.token);
      expect(mine.status === 200 && mine.body?.project?.id === createdProjectId, `got ${mine.status}`);
      const theirs = await call("GET", `/api/projects/${createdProjectId}`, paid.token);
      expectError(theirs, 404, "project_not_found");
    });

    await step("list shows my projects without blueprint bodies, and only mine", async () => {
      const mine = await call("GET", "/api/projects", free.token);
      expect(mine.status === 200 && Array.isArray(mine.body?.projects), `got ${mine.status}`);
      const row = mine.body.projects.find((p: any) => p.id === createdProjectId);
      expect(row !== undefined, "saved project is missing from the list");
      expect(row.kind === "website" && row.revision === 1 && !("blueprint" in row), "list row has the wrong shape");
      const theirs = await call("GET", "/api/projects", paid.token);
      expect(!theirs.body.projects.some((p: any) => p.id === createdProjectId), "list leaked another user's project");
      expectError(await call("GET", "/api/projects?status=bogus", free.token), 400, "invalid_request");
    });

    await step("PATCH archives, restores and renames; bad or foreign requests are rejected", async () => {
      const archive = await call("PATCH", `/api/projects/${createdProjectId}`, free.token, { status: "archived" });
      expect(archive.status === 200 && archive.body.project.status === "archived", `archive got ${archive.status}`);
      const active = await call("GET", "/api/projects", free.token);
      const archived = await call("GET", "/api/projects?status=archived", free.token);
      expect(!active.body.projects.some((p: any) => p.id === createdProjectId), "archived project still in Active");
      expect(archived.body.projects.some((p: any) => p.id === createdProjectId), "archived project missing from Archived");

      const restore = await call("PATCH", `/api/projects/${createdProjectId}`, free.token, { status: "active", name: "  Renamed  " });
      expect(restore.status === 200 && restore.body.project.status === "active", "restore failed");
      expect(restore.body.project.name === "Renamed", `name should be trimmed, got "${restore.body.project.name}"`);

      expectError(await call("PATCH", `/api/projects/${createdProjectId}`, free.token, {}), 400, "invalid_request");
      expectError(await call("PATCH", `/api/projects/${createdProjectId}`, free.token, { id: "x" }), 400, "invalid_request");
      expectError(await call("PATCH", `/api/projects/${createdProjectId}`, paid.token, { status: "archived" }), 404, "project_not_found");
    });

    /* ------------------------------ edit gates ------------------------------- */
    console.log("\nEdit route: gates (no model calls)");

    await step("no token is a 401", async () => {
      const reply = await call("POST", editPath(projectOk), null, validBody);
      expect(reply.status === 401, `got ${reply.status}`);
    });

    await step("free tier gets 403 upgrade_required", async () => {
      expectError(await call("POST", editPath(projectOk), free.token, validBody), 403, "upgrade_required");
    });

    await step("malformed and unknown project ids are 404", async () => {
      expectError(await call("POST", editPath("not-a-uuid"), paid.token, validBody), 404, "project_not_found");
      expectError(
        await call("POST", editPath("00000000-0000-4000-8000-000000000000"), paid.token, validBody),
        404,
        "project_not_found",
      );
    });

    await step("someone else's project is a 404 and stays untouched", async () => {
      expectError(await call("POST", editPath(projectOthers), paid.token, validBody), 404, "project_not_found");
      const stored = await storedBlueprint(projectOthers);
      expect(stored.revision === 1 && stored.app_name === "E2E Test Site", "other user's project changed");
    });

    await step("bad bodies are 400", async () => {
      expectError(await call("POST", editPath(projectOk), paid.token, { ...validBody, extra: 1 }), 400, "invalid_request");
      expectError(await call("POST", editPath(projectOk), paid.token, { instruction: "x" }), 400, "invalid_request");
      expectError(await call("POST", editPath(projectOk), paid.token, { instruction: "x", baseRevision: 0 }), 400, "invalid_request");
      expectError(await call("POST", editPath(projectOk), paid.token, { instruction: "   ", baseRevision: 1 }), 400, "invalid_instruction");
      expectError(
        await call("POST", editPath(projectOk), paid.token, { instruction: "a".repeat(2001), baseRevision: 1 }),
        400,
        "invalid_instruction",
      );
    });

    await step("archived project is 409 project_archived", async () => {
      expectError(await call("POST", editPath(projectArchived), paid.token, validBody), 409, "project_archived");
    });

    await step("project with no blueprint is 422 no_blueprint", async () => {
      expectError(await call("POST", editPath(projectEmpty), paid.token, validBody), 422, "no_blueprint");
    });

    await step("legacy V1 blueprint is 422 legacy_blueprint_not_editable", async () => {
      expectError(
        await call("POST", editPath(projectLegacy), paid.token, validBody),
        422,
        "legacy_blueprint_not_editable",
      );
    });

    await step("stale baseRevision is 409 revision_conflict with currentRevision", async () => {
      const reply = await call("POST", editPath(projectOk), paid.token, { instruction: "Anything.", baseRevision: 7 });
      expectError(reply, 409, "revision_conflict");
      expect(reply.body.error.currentRevision === 1, `currentRevision should be 1, got ${reply.body.error.currentRevision}`);
    });

    await step("unavailable and unknown models are 403 model_unavailable", async () => {
      expectError(await call("POST", editPath(projectOk), paid.token, { ...validBody, model: "gemini-3-5-pro" }), 403, "model_unavailable");
      expectError(await call("POST", editPath(projectOk), paid.token, { ...validBody, model: "no-such-model" }), 403, "model_unavailable");
    });

    if (pricingReady) {
      await step("a wallet with no credits is 403 plan_limit_reached, before any run row exists", async () => {
        expectError(await call("POST", editPath(projectBroke), broke.token, validBody), 403, "plan_limit_reached");
        expect((await historyFor(projectBroke)).length === 0, "a history row was created for a rejected edit");
      });
    } else {
      await step("pricing not configured fails closed with 500 edit_pricing_not_configured", async () => {
        expectError(await call("POST", editPath(projectOk), paid.token, validBody), 500, "edit_pricing_not_configured");
      });
      skip("empty-wallet check", "needs MODEL_RATES filled in edit-pricing.ts");
    }

    await step("no gate wrote a run row or touched the wallet", async () => {
      expect((await historyFor(projectOk)).length === 0, "history rows exist for the gate-test project");
      expect((await getTokenBalance(paid.id)) === paidBalanceBefore, "paid wallet balance changed during gate tests");
      expect((await storedBlueprint(projectOk)).revision === 1, "project revision changed during gate tests");
    });

    /* ------------------------------- live edits ------------------------------ */
    console.log("\nEdit route: live edits");

    if (!LIVE) {
      skip("live edit checks", "run with --live to spend model credits");
    } else if (!pricingReady) {
      skip("live edit checks", "fill in MODEL_RATES in edit-pricing.ts first");
    } else {
      const liveId = await makeProject(paid.id, "live", fixtureBlueprint());
      let revision = 1;
      let chargedTotal = 0;

      await step("a real edit saves, bumps the revision and charges exactly the reported credits", async () => {
        const before = await getTokenBalance(paid.id);
        const instruction = "Change the app name to 'E2E Renamed Site'.";
        const reply = await call("POST", editPath(liveId), paid.token, { instruction, baseRevision: revision });
        expect(reply.status === 200, `got ${reply.status} ${JSON.stringify(reply.body).slice(0, 250)}`);
        expect(reply.body.changed === true, "expected changed: true");
        expect(reply.body.revision === revision + 1, `expected revision ${revision + 1}, got ${reply.body.revision}`);
        expect(reply.body.blueprint.app_name === "E2E Renamed Site", `app_name is "${reply.body.blueprint.app_name}"`);
        const credits = reply.body.creditsCharged;
        expect(Number.isInteger(credits) && credits >= 1, `creditsCharged should be a whole number >= 1, got ${credits}`);

        const stored = await storedBlueprint(liveId);
        expect(stored.revision === revision + 1 && stored.app_name === "E2E Renamed Site", "database copy was not updated");
        expect(before - (await getTokenBalance(paid.id)) === credits, "wallet drop does not match creditsCharged");

        const rows = await historyFor(liveId);
        expect(rows.length === 1, `expected 1 history row, found ${rows.length}`);
        const row = rows[0];
        expect(row.status === "completed", `history status is ${row.status}`);
        expect(row.prompt === instruction && row.model === DEFAULT_MODEL_ID, "history prompt or model is wrong");
        expect(row.runCost === Math.min(20, Math.max(1, credits)), `run_cost ${row.runCost} is not the clamped credits (${credits})`);
        expect((row.inputTokens ?? 0) > 0 && (row.outputTokens ?? 0) > 0, "token counts were not recorded");
        expect((row.costMicroUsd ?? 0) > 0, "provider cost was not recorded");
        expect((await outstandingDraws(liveId)) === credits, "ledger draws do not match creditsCharged");

        revision += 1;
        chargedTotal += credits;
      });

      await step("replaying the old revision is a 409 that costs nothing and writes nothing", async () => {
        const before = await getTokenBalance(paid.id);
        const rowsBefore = (await historyFor(liveId)).length;
        const reply = await call("POST", editPath(liveId), paid.token, {
          instruction: "Change the app name to 'Stale Attempt'.",
          baseRevision: revision - 1,
        });
        expectError(reply, 409, "revision_conflict");
        expect(reply.body.error.currentRevision === revision, `currentRevision should be ${revision}`);
        expect((await getTokenBalance(paid.id)) === before, "wallet changed on a stale edit");
        expect((await historyFor(liveId)).length === rowsBefore, "a history row was written for a stale edit");
      });

      await step("an edit that changes nothing charges 0 and saves nothing", async () => {
        const before = await getTokenBalance(paid.id);
        const drawsBefore = await outstandingDraws(liveId);
        const reply = await call("POST", editPath(liveId), paid.token, {
          instruction: "Change the app name to 'E2E Renamed Site'.",
          baseRevision: revision,
        });
        expect(reply.status === 200, `got ${reply.status} ${JSON.stringify(reply.body).slice(0, 250)}`);
        if (reply.body.changed === true) {
          chargedTotal += reply.body.creditsCharged;
          revision = reply.body.revision;
          warn("no-op prompt made the model change something, so the no-op path was not exercised. Rerun to retry.");
          return;
        }
        expect(reply.body.creditsCharged === 0 && reply.body.revision === revision, "no-op should charge 0 and keep the revision");
        expect((await getTokenBalance(paid.id)) === before, "wallet changed on a no-op");
        expect((await outstandingDraws(liveId)) === drawsBefore, "ledger changed on a no-op");
        expect((await storedBlueprint(liveId)).revision === revision, "revision changed on a no-op");
        const completed = (await historyFor(liveId)).filter((r: any) => r.status === "completed");
        expect(completed.length >= 2, "the no-op run was not logged");
      });

      await step("two edits racing on one revision: exactly one wins, the loser is refunded", async () => {
        const before = await getTokenBalance(paid.id);
        const drawsBefore = await outstandingDraws(liveId);
        const [a, b] = await Promise.all([
          call("POST", editPath(liveId), paid.token, { instruction: "Change the hero heading to 'Alpha'.", baseRevision: revision }),
          call("POST", editPath(liveId), paid.token, { instruction: "Change the hero heading to 'Beta'.", baseRevision: revision }),
        ]);
        const replies = [a, b];
        for (const reply of replies) {
          expect(reply.status === 200 || reply.status === 409, `unexpected status ${reply.status} ${JSON.stringify(reply.body).slice(0, 200)}`);
        }
        const winners = replies.filter((r) => r.status === 200 && r.body.changed === true);
        expect(winners.length === 1, `expected exactly 1 saved edit, got ${winners.length} (statuses ${a.status}, ${b.status})`);
        const credits = winners[0].body.creditsCharged;

        expect((await storedBlueprint(liveId)).revision === revision + 1, "revision should have moved by exactly 1");
        expect(before - (await getTokenBalance(paid.id)) === credits, "wallet should drop by the winner's credits only");
        expect((await outstandingDraws(liveId)) - drawsBefore === credits, "ledger should hold only the winner's credits");

        revision += 1;
        chargedTotal += credits;
      });

      await step("ledger total equals everything the API said it charged", async () => {
        expect((await outstandingDraws(liveId)) === chargedTotal, `ledger ${await outstandingDraws(liveId)} vs reported ${chargedTotal}`);
      });
    }
  } finally {
    if (createdUserIds.length > 0) {
      try {
        await db.delete(users).where(inArray(users.id, createdUserIds));
        console.log(`\nCleaned up ${createdUserIds.length} test users.`);
      } catch (error) {
        console.error(
          `\nCLEANUP FAILED. Delete users with email like 'e2e-edit-${RUN_ID}-%@example.test' by hand.`,
          error,
        );
      }
    }
    server.close();
  }

  const failed = results.filter((r) => r.outcome === "fail").length;
  const passed = results.filter((r) => r.outcome === "pass").length;
  const skipped = results.filter((r) => r.outcome === "skip").length;
  console.log(`\n${passed} passed, ${failed} failed, ${skipped} skipped, ${warnings.length} warnings`);
  return failed > 0 ? 1 : 0;
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error("check-edit-flow crashed:", error);
    process.exit(1);
  });
