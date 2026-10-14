import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedUser } from "../helpers/testDb";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

import { db, sessions, users } from "../../src/db";
import {
  createSession,
  findActiveSession,
  hashSessionToken,
  revokeAllSessions,
  revokeSession,
} from "../../src/lib/sessions";

/** Sessions: creation, lookup, expiry, revocation, pruning, and database-failure behaviour. */

const META = { userAgent: "vitest", ipAddress: "127.0.0.1" };
const DAY_MS = 86_400_000;

beforeEach(async () => {
  await resetTables();
});

async function sessionRows(userId: string) {
  return db.select().from(sessions).where(eq(sessions.userId, userId));
}

describe("createSession", () => {
  it("stores only a hash of the token, never the token itself", async () => {
    const user = await seedUser();
    const { token } = await createSession(user.id, META);
    const [row] = await sessionRows(user.id);
    expect(row.tokenHash).toBe(hashSessionToken(token));
    expect(JSON.stringify(row)).not.toContain(token);
  });

  it("expires after the configured number of days", async () => {
    const user = await seedUser();
    const { expiresAt } = await createSession(user.id, META);
    const days = (expiresAt.getTime() - Date.now()) / DAY_MS;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThan(30.1);
  });

  it("keeps only the 10 newest sessions per user", async () => {
    const user = await seedUser();
    const tokens: string[] = [];
    for (let i = 0; i < 12; i += 1) {
      tokens.push((await createSession(user.id, META)).token);
    }
    // Pruning runs in the background after each login.
    await vi.waitFor(
      async () => {
        expect(await sessionRows(user.id)).toHaveLength(10);
      },
      { timeout: 10_000, interval: 100 },
    );
    expect(await findActiveSession(tokens[11])).toBeDefined();
    expect(await findActiveSession(tokens[0])).toBeUndefined();
  });

  it("never prunes another user's sessions", async () => {
    const alice = await seedUser();
    const bob = await seedUser();
    await createSession(bob.id, META);
    for (let i = 0; i < 12; i += 1) await createSession(alice.id, META);
    await vi.waitFor(async () => expect(await sessionRows(alice.id)).toHaveLength(10), { timeout: 10_000, interval: 100 });
    expect(await sessionRows(bob.id)).toHaveLength(1);
  });
});

describe("findActiveSession", () => {
  it("returns the session and the user for a valid token, without secrets", async () => {
    const user = await seedUser({ tier: "pro" });
    const { token } = await createSession(user.id, META);
    const context = await findActiveSession(token);
    expect(context).toBeDefined();
    expect(context?.user.id).toBe(user.id);
    expect(context?.user.tier).toBe("pro");
    expect(context?.user).not.toHaveProperty("passwordHash");
  });

  it("returns nothing for an unknown but well-formed token", async () => {
    await seedUser();
    expect(await findActiveSession("a".repeat(43))).toBeUndefined();
  });

  it("returns nothing for a malformed token without touching the database", async () => {
    vi.spyOn(db, "select").mockImplementation((() => {
      throw new Error("the database must not be queried for a malformed token");
    }) as any);
    expect(await findActiveSession("short")).toBeUndefined();
    expect(await findActiveSession("a".repeat(42) + "+")).toBeUndefined();
  });

  it("returns nothing once the session has expired", async () => {
    const user = await seedUser();
    const { token } = await createSession(user.id, META);
    await db
      .update(sessions)
      .set({ createdAt: new Date(Date.now() - 2 * DAY_MS), expiresAt: new Date(Date.now() - DAY_MS) })
      .where(eq(sessions.userId, user.id));
    expect(await findActiveSession(token)).toBeUndefined();
  });

  it("returns nothing for a disabled account", async () => {
    const user = await seedUser();
    const { token } = await createSession(user.id, META);
    await db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, user.id));
    expect(await findActiveSession(token)).toBeUndefined();
  });

  it("reads tier and role from the database on every call, so plan changes apply at once", async () => {
    const user = await seedUser({ tier: "free" });
    const { token } = await createSession(user.id, META);
    expect((await findActiveSession(token))?.user.tier).toBe("free");
    await db.update(users).set({ tier: "elite" }).where(eq(users.id, user.id));
    expect((await findActiveSession(token))?.user.tier).toBe("elite");
  });

  it("refreshes last_used_at when it is more than 5 minutes old", async () => {
    const user = await seedUser();
    const { token } = await createSession(user.id, META);
    await db.update(sessions).set({ lastUsedAt: new Date(Date.now() - 10 * 60 * 1000) }).where(eq(sessions.userId, user.id));
    await findActiveSession(token);
    const [row] = await sessionRows(user.id);
    expect(Date.now() - row.lastUsedAt.getTime()).toBeLessThan(60 * 1000);
  });

  it("answers a database failure with a 503, never as an invalid token", async () => {
    // Regression: a database hiccup used to look like a 401, and the app answered a 401 on
    // start-up by deleting the saved sign-in, so one slow database wake-up logged people out.
    const user = await seedUser();
    const { token } = await createSession(user.id, META);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(db, "select").mockImplementation((() => {
      throw new Error("connection terminated unexpectedly");
    }) as any);
    await expect(findActiveSession(token)).rejects.toMatchObject({ status: 503, code: "service_unavailable" });
  });
});

describe("revocation", () => {
  it("revokeSession ends that session only", async () => {
    const user = await seedUser();
    const first = await createSession(user.id, META);
    const second = await createSession(user.id, META);
    const context = await findActiveSession(first.token);
    await revokeSession(context!.sessionId);
    expect(await findActiveSession(first.token)).toBeUndefined();
    expect(await findActiveSession(second.token)).toBeDefined();
  });

  it("revokeAllSessions ends every session of that user and nobody else's", async () => {
    const alice = await seedUser();
    const bob = await seedUser();
    const a1 = await createSession(alice.id, META);
    const a2 = await createSession(alice.id, META);
    const b1 = await createSession(bob.id, META);
    await revokeAllSessions(alice.id);
    expect(await findActiveSession(a1.token)).toBeUndefined();
    expect(await findActiveSession(a2.token)).toBeUndefined();
    expect(await findActiveSession(b1.token)).toBeDefined();
  });
});
