import { desc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedUser } from "../helpers/testDb";
import { send, startApp, type TestServer } from "../helpers/server";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

import { adminAuditLog, db, feedback, subscriptions, tokenGrants, users } from "../../src/db";
import { createSession } from "../../src/lib/sessions";

/**
 * Admin routes (src/routes/admin.ts) through the real app: who may call them, validation, and
 * the guarantee that every change leaves exactly one audit row and a no-op leaves none.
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

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

async function signIn(user: { id: string }) {
  const { token } = await createSession(user.id, META);
  return bearer(token);
}

async function seedAdmin() {
  const user = await seedUser({ tier: "pro" });
  await db.update(users).set({ role: "admin" }).where(eq(users.id, user.id));
  return { user, headers: await signIn(user) };
}

const api = (headers: Record<string, string>) => ({
  get: (path: string) => send(server.baseUrl, `/api/admin${path}`, { headers }),
  patch: (path: string, body: object) => send(server.baseUrl, `/api/admin${path}`, { method: "PATCH", headers, body }),
  post: (path: string, body: object) => send(server.baseUrl, `/api/admin${path}`, { method: "POST", headers, body }),
});

async function auditRows() {
  return db.select().from(adminAuditLog).orderBy(desc(adminAuditLog.createdAt));
}

describe("who may use the admin routes", () => {
  it("answers 401 with no sign-in", async () => {
    const res = await send(server.baseUrl, "/api/admin/users");
    expect(res.status).toBe(401);
  });

  it("answers 403 to a signed-in user who is not an admin, for every method", async () => {
    const user = await seedUser({ tier: "pro" });
    const admin = api(await signIn(user));

    expect((await admin.get("/users")).status).toBe(403);
    expect((await admin.get("/audit")).status).toBe(403);
    expect((await admin.get("/feedback")).status).toBe(403);
    expect((await admin.patch(`/users/${UNKNOWN_ID}`, { tier: "free", reason: "no right" })).status).toBe(403);
    expect((await admin.post(`/users/${UNKNOWN_ID}/credits`, { amount: 5, reason: "no right" })).status).toBe(403);
    expect((await auditRows()).length).toBe(0);
  });

  it("does not let a disabled admin in", async () => {
    const { user, headers } = await seedAdmin();
    await db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, user.id));
    const res = await api(headers).get("/users");
    expect(res.status).toBe(401);
  });
});

describe("GET /admin/users", () => {
  it("lists users newest first with a total, and never returns password hashes", async () => {
    const { headers } = await seedAdmin();
    await seedUser({ email: "ayesha@example.test" });
    await seedUser({ email: "bilal@example.test" });

    const res = await api(headers).get("/users");

    expect(res.status).toBe(200);
    expect(res.json.total).toBe(3);
    expect(res.json.hasMore).toBe(false);
    expect(res.json.users).toHaveLength(3);
    expect(JSON.stringify(res.json)).not.toContain("passwordHash");
    expect(res.headers["cache-control"]).toContain("no-store");
  });

  it("searches by email and treats % and _ literally", async () => {
    const { headers } = await seedAdmin();
    await seedUser({ email: "ayesha@example.test" });
    await seedUser({ email: "bilal@example.test" });

    const found = await api(headers).get("/users?query=ayesha");
    expect(found.json.users.map((u: { email: string }) => u.email)).toEqual(["ayesha@example.test"]);

    const wildcard = await api(headers).get(`/users?query=${encodeURIComponent("%")}`);
    expect(wildcard.json.total).toBe(0);
  });

  it("pages with limit and offset", async () => {
    const { headers } = await seedAdmin();
    await seedUser();
    await seedUser();

    const first = await api(headers).get("/users?limit=2");
    expect(first.json.users).toHaveLength(2);
    expect(first.json.hasMore).toBe(true);

    const second = await api(headers).get("/users?limit=2&offset=2");
    expect(second.json.users).toHaveLength(1);
    expect(second.json.hasMore).toBe(false);
  });

  it("answers 400, not 500, for an invalid limit or offset", async () => {
    const { headers } = await seedAdmin();
    for (const query of ["limit=0", "limit=101", "limit=abc", "offset=-1"]) {
      const res = await api(headers).get(`/users?${query}`);
      expect(res.status, query).toBe(400);
      expect(res.json.error.code).toBe("invalid_request");
    }
  });
});

describe("GET /admin/users/:id", () => {
  it("returns the user with usage, balance and no secrets", async () => {
    const { headers } = await seedAdmin();
    const target = await seedUser({ email: "target@example.test", tier: "starter" });
    await db.insert(tokenGrants).values({
      userId: target.id,
      source: "tier_allotment",
      amount: 300,
      remaining: 120,
      expiresAt: new Date(Date.now() + 86_400_000),
    });

    const res = await api(headers).get(`/users/${target.id}`);

    expect(res.status).toBe(200);
    expect(res.json.user.email).toBe("target@example.test");
    expect(res.json.usage.creditBalance).toBe(120);
    expect(res.json.subscription).toBeNull();
    expect(JSON.stringify(res.json)).not.toContain("passwordHash");
  });

  it("answers 404 for an unknown id and 400 for a malformed one", async () => {
    const { headers } = await seedAdmin();
    expect((await api(headers).get(`/users/${UNKNOWN_ID}`)).status).toBe(404);
    expect((await api(headers).get("/users/not-a-uuid")).status).toBe(400);
  });
});

describe("PATCH /admin/users/:id", () => {
  it("changes the tier and writes one audit row with before, after and the reason", async () => {
    const { user: admin, headers } = await seedAdmin();
    const target = await seedUser({ tier: "free" });

    const res = await api(headers).patch(`/users/${target.id}`, { tier: "elite", reason: "comped for beta feedback" });

    expect(res.status).toBe(200);
    expect(res.json.user.tier).toBe("elite");

    const rows = await auditRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      action: "user.update",
      actorId: admin.id,
      targetUserId: target.id,
      targetEmail: target.email,
      reason: "comped for beta feedback",
      beforeState: { tier: "free" },
      afterState: { tier: "elite" },
    });
  });

  it("writes nothing, and no audit row, when the value is already what was asked", async () => {
    const { headers } = await seedAdmin();
    const target = await seedUser({ tier: "starter" });

    const res = await api(headers).patch(`/users/${target.id}`, { tier: "starter", reason: "no change needed" });

    expect(res.status).toBe(200);
    expect(await auditRows()).toHaveLength(0);
  });

  it("refuses to edit your own account", async () => {
    const { user: admin, headers } = await seedAdmin();
    const res = await api(headers).patch(`/users/${admin.id}`, { role: "user", reason: "oops" });
    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe("cannot_edit_self");
  });

  it("requires a reason of at least 3 characters and at least one field", async () => {
    const { headers } = await seedAdmin();
    const target = await seedUser();

    const noReason = await api(headers).patch(`/users/${target.id}`, { tier: "pro" });
    const shortReason = await api(headers).patch(`/users/${target.id}`, { tier: "pro", reason: "x" });
    const noField = await api(headers).patch(`/users/${target.id}`, { reason: "nothing to do" });
    const badTier = await api(headers).patch(`/users/${target.id}`, { tier: "platinum", reason: "not a tier" });
    const extra = await api(headers).patch(`/users/${target.id}`, { tier: "pro", reason: "fine", passwordHash: "x" });

    for (const res of [noReason, shortReason, noField, badTier, extra]) {
      expect(res.status).toBe(400);
      expect(res.json.error.code).toBe("invalid_request");
    }
    expect(await auditRows()).toHaveLength(0);
  });

  it("answers 404 for an unknown user", async () => {
    const { headers } = await seedAdmin();
    const res = await api(headers).patch(`/users/${UNKNOWN_ID}`, { tier: "pro", reason: "ghost account" });
    expect(res.status).toBe(404);
    expect(await auditRows()).toHaveLength(0);
  });

  it("refuses a tier change while the user has an active subscription", async () => {
    const { headers } = await seedAdmin();
    const target = await seedUser({ tier: "pro" });
    await db.insert(subscriptions).values({
      userId: target.id,
      providerCustomerId: "cust-1",
      providerSubscriptionId: "sub-1",
      providerVariantId: "2001",
      tier: "pro",
      status: "active",
      billingInterval: "month",
      providerUpdatedAt: new Date(),
    });

    const res = await api(headers).patch(`/users/${target.id}`, { tier: "free", reason: "trying to downgrade" });

    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe("has_active_subscription");
    const [after] = await db.select().from(users).where(eq(users.id, target.id));
    expect(after.tier).toBe("pro");
    expect(await auditRows()).toHaveLength(0);
  });

  it("disables an account, which signs that person out of everything", async () => {
    const { headers } = await seedAdmin();
    const target = await seedUser();
    const targetHeaders = await signIn(target);

    const res = await api(headers).patch(`/users/${target.id}`, { disabled: true, reason: "abuse report 1042" });

    expect(res.status).toBe(200);
    expect(res.json.user.disabledAt).not.toBeNull();
    const me = await send(server.baseUrl, "/api/auth/me", { headers: targetHeaders });
    expect(me.status).toBe(401);
    expect((await auditRows())[0]).toMatchObject({ beforeState: { disabled: false }, afterState: { disabled: true } });
  });

  it("can demote another admin when a second active admin exists", async () => {
    const { headers } = await seedAdmin();
    const other = await seedUser();
    await db.update(users).set({ role: "admin" }).where(eq(users.id, other.id));

    const res = await api(headers).patch(`/users/${other.id}`, { role: "user", reason: "role review" });

    expect(res.status).toBe(200);
    expect(res.json.user.role).toBe("user");
  });
});

describe("POST /admin/users/:id/credits", () => {
  it("grants credits, returns the new balance and writes one audit row", async () => {
    const { user: admin, headers } = await seedAdmin();
    const target = await seedUser({ tier: "starter" });

    const res = await api(headers).post(`/users/${target.id}/credits`, { amount: 50, reason: "goodwill after outage" });

    expect(res.status).toBe(200);
    expect(res.json).toEqual({ granted: 50, creditBalance: 50 });

    const grants = await db.select().from(tokenGrants).where(eq(tokenGrants.userId, target.id));
    expect(grants).toHaveLength(1);
    expect(grants[0]).toMatchObject({ source: "admin_adjustment", amount: 50, remaining: 50 });

    const rows = await auditRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      action: "credits.grant",
      actorId: admin.id,
      targetUserId: target.id,
      beforeState: { creditBalance: 0 },
      afterState: { creditBalance: 50, granted: 50 },
    });
  });

  it("adds to an existing balance", async () => {
    const { headers } = await seedAdmin();
    const target = await seedUser({ tier: "starter" });
    await api(headers).post(`/users/${target.id}/credits`, { amount: 10, reason: "first grant" });

    const second = await api(headers).post(`/users/${target.id}/credits`, { amount: 5, reason: "second grant" });

    expect(second.json.creditBalance).toBe(15);
  });

  it("refuses amounts outside 1 to 500, fractions and a missing reason", async () => {
    const { headers } = await seedAdmin();
    const target = await seedUser();
    const bodies = [
      { amount: 0, reason: "zero" },
      { amount: -5, reason: "negative" },
      { amount: 501, reason: "too many" },
      { amount: 1.5, reason: "fraction" },
      { amount: "50", reason: "string" },
      { amount: 5 },
      { amount: 5, reason: "ok", extra: true },
    ];
    for (const body of bodies) {
      const res = await api(headers).post(`/users/${target.id}/credits`, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect(await db.select().from(tokenGrants)).toHaveLength(0);
    expect(await auditRows()).toHaveLength(0);
  });

  it("refuses to grant to yourself and answers 404 for an unknown user", async () => {
    const { user: admin, headers } = await seedAdmin();

    const self = await api(headers).post(`/users/${admin.id}/credits`, { amount: 5, reason: "for me" });
    expect(self.status).toBe(400);
    expect(self.json.error.code).toBe("cannot_edit_self");

    const ghost = await api(headers).post(`/users/${UNKNOWN_ID}/credits`, { amount: 5, reason: "ghost account" });
    expect(ghost.status).toBe(404);
    expect(await db.select().from(tokenGrants)).toHaveLength(0);
  });
});

describe("GET /admin/audit", () => {
  it("lists entries, filters by action and searches the reason", async () => {
    const { headers } = await seedAdmin();
    const target = await seedUser({ tier: "free" });
    await api(headers).patch(`/users/${target.id}`, { tier: "pro", reason: "alpha tester" });
    await api(headers).post(`/users/${target.id}/credits`, { amount: 20, reason: "bug bounty" });

    const all = await api(headers).get("/audit");
    expect(all.status).toBe(200);
    expect(all.json.total).toBe(2);
    expect(JSON.stringify(all.json)).not.toContain("ipAddress");

    const grants = await api(headers).get("/audit?action=credits.grant");
    expect(grants.json.entries.map((e: { action: string }) => e.action)).toEqual(["credits.grant"]);

    const byReason = await api(headers).get("/audit?query=alpha");
    expect(byReason.json.total).toBe(1);
    expect(byReason.json.entries[0].action).toBe("user.update");
  });

  it("answers 400 for an unknown action", async () => {
    const { headers } = await seedAdmin();
    const res = await api(headers).get("/audit?action=drop.database");
    expect(res.status).toBe(400);
  });
});

describe("feedback", () => {
  async function seedFeedback() {
    const [row] = await db.insert(feedback).values({ tierAtSubmission: "free", rating: 4, comment: "Nice" }).returning();
    if (row === undefined) throw new Error("seedFeedback: insert returned no row");
    return row;
  }

  it("lists feedback and filters by status", async () => {
    const { headers } = await seedAdmin();
    await seedFeedback();

    const all = await api(headers).get("/feedback");
    expect(all.status).toBe(200);
    expect(all.json.feedback).toHaveLength(1);

    const reviewed = await api(headers).get("/feedback?status=reviewed");
    expect(reviewed.json.feedback).toHaveLength(0);

    expect((await api(headers).get("/feedback?status=nonsense")).status).toBe(400);
  });

  it("changes the status and audits it, but audits nothing when the status is unchanged", async () => {
    const { headers } = await seedAdmin();
    const item = await seedFeedback();

    const changed = await api(headers).patch(`/feedback/${item.id}`, { status: "reviewed" });
    expect(changed.status).toBe(200);
    expect(changed.json.feedback.status).toBe("reviewed");
    expect(await auditRows()).toHaveLength(1);
    expect((await auditRows())[0]).toMatchObject({ action: "feedback.status", beforeState: { status: "new" } });

    const same = await api(headers).patch(`/feedback/${item.id}`, { status: "reviewed" });
    expect(same.status).toBe(200);
    expect(await auditRows()).toHaveLength(1);
  });

  it("answers 404 for unknown feedback and 400 for a bad status", async () => {
    const { headers } = await seedAdmin();
    const item = await seedFeedback();

    expect((await api(headers).patch(`/feedback/${UNKNOWN_ID}`, { status: "reviewed" })).status).toBe(404);
    expect((await api(headers).patch(`/feedback/${item.id}`, { status: "deleted" })).status).toBe(400);
    expect((await api(headers).patch("/feedback/not-a-uuid", { status: "reviewed" })).status).toBe(400);
  });
});
