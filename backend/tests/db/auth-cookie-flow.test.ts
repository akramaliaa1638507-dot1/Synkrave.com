import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedGrant, seedUser } from "../helpers/testDb";
import { send, startApp, type TestServer } from "../helpers/server";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

import { db } from "../../src/db";
import { hashPassword } from "../../src/lib/password";
import { createSession } from "../../src/lib/sessions";

/**
 * Sign-in over HTTP through the real app: Bearer tokens (native), the HttpOnly cookie (web), the
 * Origin check on state-changing cookie requests, cookie clearing, CORS credentials, and the
 * credit level sent to the app.
 */

const ALLOWED_ORIGIN = "https://www.synkrave.com";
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
});

async function signedIn(tier: "free" | "pro" = "pro") {
  const user = await seedUser({ tier });
  const { token } = await createSession(user.id, META);
  return { user, token };
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
const cookie = (token: string) => ({ cookie: `synkrave_session=${token}` });
const clearsCookie = (setCookies: string[]) =>
  setCookies.some((value) => /^synkrave_session=;/.test(value) && value.includes("Max-Age=0"));

describe("who is signed in", () => {
  it("accepts a Bearer token and never returns secrets", async () => {
    const { user, token } = await signedIn();
    const res = await send(server.baseUrl, "/api/auth/me", { headers: bearer(token) });
    expect(res.status).toBe(200);
    expect(res.json.user.email).toBe(user.email);
    expect(res.json.user).not.toHaveProperty("passwordHash");
    expect(res.headers["cache-control"]).toContain("no-store");
  });

  it("accepts the session cookie for a read request without any Origin header", async () => {
    const { user, token } = await signedIn();
    const res = await send(server.baseUrl, "/api/auth/me", { headers: cookie(token) });
    expect(res.status).toBe(200);
    expect(res.json.user.email).toBe(user.email);
  });

  it("answers 401 with no credentials", async () => {
    const res = await send(server.baseUrl, "/api/auth/me");
    expect(res.status).toBe(401);
    expect(res.headers["www-authenticate"]).toBeDefined();
  });

  it("lets the Authorization header win over the cookie when both are present", async () => {
    const { token } = await signedIn();
    const dead = "a".repeat(43);
    const validHeader = await send(server.baseUrl, "/api/auth/me", { headers: { ...bearer(token), ...cookie(dead) } });
    expect(validHeader.status).toBe(200);
    const invalidHeader = await send(server.baseUrl, "/api/auth/me", { headers: { ...bearer(dead), ...cookie(token) } });
    expect(invalidHeader.status).toBe(401);
  });

  it("answers 401 for an unknown cookie and tells the browser to delete it", async () => {
    const res = await send(server.baseUrl, "/api/auth/me", { headers: cookie("a".repeat(43)) });
    expect(res.status).toBe(401);
    expect(clearsCookie(res.setCookies)).toBe(true);
  });

  it("answers 503, and keeps the cookie, when the database is unavailable", async () => {
    // Regression: this used to be a 401, which made the app delete the saved sign-in.
    const { token } = await signedIn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(db, "select").mockImplementation((() => {
      throw new Error("connection terminated unexpectedly");
    }) as any);
    const res = await send(server.baseUrl, "/api/auth/me", { headers: cookie(token) });
    expect(res.status).toBe(503);
    expect(res.json.error.code).toBe("service_unavailable");
    expect(res.setCookies).toHaveLength(0);
  });
});

describe("credit level sent to the app", () => {
  it("is null on the free plan", async () => {
    const { token } = await signedIn("free");
    const res = await send(server.baseUrl, "/api/auth/me", { headers: bearer(token) });
    expect(res.json.user.credits).toBeNull();
  });

  it("is exhausted for a paid plan with no credits, so the Upgrade button shows", async () => {
    const { token } = await signedIn("pro");
    const res = await send(server.baseUrl, "/api/auth/me", { headers: bearer(token) });
    expect(res.json.user.credits).toEqual({ remaining: 0, allotment: 1200, level: "exhausted" });
  });

  it("is low at 10% of the monthly allowance or less, and ok above it", async () => {
    const { user, token } = await signedIn("pro");
    await seedGrant({ userId: user.id, amount: 1200, remaining: 100 });
    const low = await send(server.baseUrl, "/api/auth/me", { headers: bearer(token) });
    expect(low.json.user.credits.level).toBe("low");

    await seedGrant({ userId: user.id, amount: 1200, remaining: 600 });
    const ok = await send(server.baseUrl, "/api/auth/me", { headers: bearer(token) });
    expect(ok.json.user.credits.level).toBe("ok");
    expect(ok.json.user.credits.remaining).toBe(700);
  });
});

describe("state-changing requests with the cookie (Origin check)", () => {
  const logout = (token: string, headers: Record<string, string> = {}) =>
    send(server.baseUrl, "/api/auth/logout", { method: "POST", headers: { ...cookie(token), ...headers } });

  it("blocks a POST with no Origin", async () => {
    const { token } = await signedIn();
    const res = await logout(token);
    expect(res.status).toBe(403);
    expect(res.json.error.code).toBe("untrusted_origin");
    // The session was not touched.
    expect((await send(server.baseUrl, "/api/auth/me", { headers: cookie(token) })).status).toBe(200);
  });

  it("blocks a POST from an origin that is not ours", async () => {
    const { token } = await signedIn();
    expect((await logout(token, { origin: "https://evil.example" })).status).toBe(403);
    expect((await logout(token, { origin: "https://synkrave.com.evil.example" })).status).toBe(403);
    expect((await logout(token, { origin: "null" })).status).toBe(403);
  });

  it("allows a POST from our own origin, clears the cookie, and ends the session", async () => {
    const { token } = await signedIn();
    const res = await logout(token, { origin: ALLOWED_ORIGIN });
    expect(res.status).toBe(204);
    expect(clearsCookie(res.setCookies)).toBe(true);
    expect((await send(server.baseUrl, "/api/auth/me", { headers: cookie(token) })).status).toBe(401);
  });

  it("accepts a same-origin browser request that sends no Origin header", async () => {
    const { token } = await signedIn();
    const res = await logout(token, { "sec-fetch-site": "same-origin" });
    expect(res.status).toBe(204);
  });

  it("does not apply the Origin check to Bearer-token requests", async () => {
    const { token } = await signedIn();
    const res = await send(server.baseUrl, "/api/auth/logout", { method: "POST", headers: bearer(token) });
    expect(res.status).toBe(204);
  });
});

describe("logging in", () => {
  const PASSWORD = "Correct-Horse-Battery-9!";

  async function userWithPassword() {
    return seedUser({ passwordHash: await hashPassword(PASSWORD) });
  }

  it("gives the web app a cookie and keeps the token out of the response", async () => {
    const user = await userWithPassword();
    const res = await send(server.baseUrl, "/api/auth/login", {
      method: "POST",
      headers: { "x-synkrave-client": "web", origin: ALLOWED_ORIGIN },
      body: { email: user.email, password: PASSWORD },
    });
    expect(res.status).toBe(200);
    expect(res.json.token).toBeUndefined();
    expect(res.json.user.email).toBe(user.email);

    const setCookie = res.setCookies.find((value) => value.startsWith("synkrave_session="));
    expect(setCookie).toBeDefined();
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");

    // The cookie it set really signs the browser in.
    const token = /synkrave_session=([^;]+)/.exec(setCookie as string)?.[1] as string;
    const me = await send(server.baseUrl, "/api/auth/me", { headers: cookie(token) });
    expect(me.status).toBe(200);
  });

  it("gives native clients the token in the response and sets no cookie", async () => {
    const user = await userWithPassword();
    const res = await send(server.baseUrl, "/api/auth/login", {
      method: "POST",
      body: { email: user.email, password: PASSWORD },
    });
    expect(res.status).toBe(200);
    expect(typeof res.json.token).toBe("string");
    expect(res.json.token).toHaveLength(43);
    expect(res.setCookies).toHaveLength(0);
  });

  it("rejects a wrong password", async () => {
    const user = await userWithPassword();
    const res = await send(server.baseUrl, "/api/auth/login", {
      method: "POST",
      body: { email: user.email, password: "Wrong-Password-1!" },
    });
    expect(res.status).toBe(401);
  });
});

describe("CORS and credentials", () => {
  const preflight = (origin: string) =>
    send(server.baseUrl, "/api/auth/me", {
      method: "OPTIONS",
      headers: {
        origin,
        "access-control-request-method": "GET",
        "access-control-request-headers": "x-synkrave-client",
      },
    });

  it("lets a known origin send cookies and the custom client header", async () => {
    const res = await preflight(ALLOWED_ORIGIN);
    expect(res.status).toBe(204);
    expect(res.headers["access-control-allow-origin"]).toBe(ALLOWED_ORIGIN);
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
    expect(String(res.headers["access-control-allow-headers"]).toLowerCase()).toContain("x-synkrave-client");
  });

  it("never allows credentials for an origin that is not on the known list", async () => {
    const res = await preflight("https://evil.example");
    expect(res.headers["access-control-allow-credentials"]).toBeUndefined();
  });
});
