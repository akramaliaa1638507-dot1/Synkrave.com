import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Origin trust and the session cookie. No database needed.
 *
 * Origin config is read once and cached, so each test that changes the environment reloads the
 * modules first (vi.resetModules) and then imports them fresh.
 */

const ENV_KEYS = ["FRONTEND_URL", "CORS_ORIGIN", "ALLOW_LOCALHOST_ORIGINS", "SESSION_COOKIE_DOMAIN"] as const;
const saved: Record<string, string | undefined> = {};
for (const key of ENV_KEYS) saved[key] = process.env[key];

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

async function loadOrigins(env: Partial<Record<(typeof ENV_KEYS)[number], string>> = {}) {
  vi.resetModules();
  for (const key of ENV_KEYS) delete process.env[key];
  for (const [key, value] of Object.entries(env)) process.env[key] = value;
  return import("../../src/lib/allowedOrigins");
}

const TEAM = "akinvestglobaltradex786818-creators-projects";

describe("isKnownOrigin", () => {
  it("always trusts the production site, with or without www", async () => {
    const { isKnownOrigin } = await loadOrigins();
    expect(isKnownOrigin("https://synkrave.com")).toBe(true);
    expect(isKnownOrigin("https://www.synkrave.com")).toBe(true);
  });

  it("rejects look-alikes, other schemes and the literal string 'null'", async () => {
    const { isKnownOrigin } = await loadOrigins();
    expect(isKnownOrigin("https://evil.example")).toBe(false);
    expect(isKnownOrigin("https://synkrave.com.evil.example")).toBe(false);
    expect(isKnownOrigin("http://synkrave.com")).toBe(false);
    expect(isKnownOrigin("https://synkrave.com:8443")).toBe(false);
    expect(isKnownOrigin("null")).toBe(false);
    expect(isKnownOrigin("")).toBe(false);
  });

  it("trusts origins from CORS_ORIGIN and FRONTEND_URL, ignoring case and trailing slashes", async () => {
    const { isKnownOrigin } = await loadOrigins({
      CORS_ORIGIN: "https://App.Example.test/, https://second.example.test",
      FRONTEND_URL: "https://third.example.test",
    });
    expect(isKnownOrigin("https://app.example.test")).toBe(true);
    expect(isKnownOrigin("https://second.example.test")).toBe(true);
    expect(isKnownOrigin("https://third.example.test")).toBe(true);
    expect(isKnownOrigin("https://other.example.test")).toBe(false);
  });

  it("trusts this team's preview deployments of synkrave projects, such as the Next.js site", async () => {
    const { isKnownOrigin } = await loadOrigins();
    expect(isKnownOrigin(`https://synkrave-web-git-main-${TEAM}.vercel.app`)).toBe(true);
    expect(isKnownOrigin(`https://synkrave-web-abc123xyz-${TEAM}.vercel.app`)).toBe(true);
  });

  it("does not trust bare vercel.app names, other teams, or other project prefixes", async () => {
    const { isKnownOrigin } = await loadOrigins();
    // Anyone can register a project called synkrave-x on their own account.
    expect(isKnownOrigin("https://synkrave-x.vercel.app")).toBe(false);
    expect(isKnownOrigin("https://synkrave-web-git-main-someone-elses-projects.vercel.app")).toBe(false);
    expect(isKnownOrigin(`https://evil-web-git-main-${TEAM}.vercel.app`)).toBe(false);
    expect(isKnownOrigin(`http://synkrave-web-git-main-${TEAM}.vercel.app`)).toBe(false);
  });

  it("allows localhost by default and can switch it off", async () => {
    const on = await loadOrigins();
    expect(on.isKnownOrigin("http://localhost:3000")).toBe(true);
    expect(on.isKnownOrigin("http://127.0.0.1:8081")).toBe(true);

    const off = await loadOrigins({ ALLOW_LOCALHOST_ORIGINS: "false" });
    expect(off.isKnownOrigin("http://localhost:3000")).toBe(false);
    expect(off.isKnownOrigin("http://127.0.0.1:8081")).toBe(false);
    // Switching localhost off must not affect real origins.
    expect(off.isKnownOrigin("https://www.synkrave.com")).toBe(true);
  });
});

describe("corsAllowsOrigin", () => {
  it("always allows requests with no Origin header (native app, server to server)", async () => {
    const { corsAllowsOrigin } = await loadOrigins({ CORS_ORIGIN: "https://app.example.test" });
    expect(corsAllowsOrigin(undefined)).toBe(true);
  });

  it("reflects any origin for CORS when nothing is configured", async () => {
    const { corsAllowsOrigin } = await loadOrigins();
    expect(corsAllowsOrigin("https://anything.example")).toBe(true);
  });

  it("restricts CORS to known origins once configured", async () => {
    const { corsAllowsOrigin } = await loadOrigins({ CORS_ORIGIN: "https://app.example.test" });
    expect(corsAllowsOrigin("https://app.example.test")).toBe(true);
    expect(corsAllowsOrigin("https://www.synkrave.com")).toBe(true);
    expect(corsAllowsOrigin("https://evil.example")).toBe(false);
  });

  it("treats * as any origin for CORS only, never as a trusted origin for cookies", async () => {
    const { corsAllowsOrigin, isKnownOrigin } = await loadOrigins({ CORS_ORIGIN: "*" });
    expect(corsAllowsOrigin("https://evil.example")).toBe(true);
    expect(isKnownOrigin("https://evil.example")).toBe(false);
  });
});

function fakeReq(headers: Record<string, string> = {}, secure = false) {
  return { get: (name: string) => headers[name.toLowerCase()], secure } as any;
}

function fakeRes() {
  const appended: string[] = [];
  return { append: (_name: string, value: string) => appended.push(value), appended } as any;
}

describe("session cookie", () => {
  it("parses cookies, keeping the first of duplicates and skipping malformed pieces", async () => {
    const { parseCookies } = await import("../../src/lib/sessionCookie");
    expect(parseCookies("a=1; b=2")).toEqual({ a: "1", b: "2" });
    expect(parseCookies("a=1; a=2")).toEqual({ a: "1" });
    expect(parseCookies("garbage; a=1; =x")).toEqual({ a: "1" });
    expect(parseCookies(undefined)).toEqual({});
    expect(parseCookies("a=" + "x".repeat(5000))).toEqual({});
  });

  it("reads the session cookie and treats an empty one as absent", async () => {
    const { readSessionCookie } = await import("../../src/lib/sessionCookie");
    expect(readSessionCookie(fakeReq({ cookie: "other=1; synkrave_session=abc" }))).toBe("abc");
    expect(readSessionCookie(fakeReq({ cookie: "synkrave_session=" }))).toBeUndefined();
    expect(readSessionCookie(fakeReq({}))).toBeUndefined();
  });

  it("recognises the web client header, ignoring case and spaces", async () => {
    const { wantsCookieSession } = await import("../../src/lib/sessionCookie");
    expect(wantsCookieSession(fakeReq({ "x-synkrave-client": "web" }))).toBe(true);
    expect(wantsCookieSession(fakeReq({ "x-synkrave-client": "  WEB " }))).toBe(true);
    expect(wantsCookieSession(fakeReq({ "x-synkrave-client": "ios" }))).toBe(false);
    expect(wantsCookieSession(fakeReq({}))).toBe(false);
  });

  it("sets an HttpOnly, SameSite=Lax cookie that lasts until the session expires", async () => {
    const { setSessionCookie } = await import("../../src/lib/sessionCookie");
    const res = fakeRes();
    setSessionCookie(fakeReq(), res, "tok", new Date(Date.now() + 3600 * 1000));
    const cookie: string = res.appended[0];
    expect(cookie).toMatch(/^synkrave_session=tok;/);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/");
    const maxAge = Number(/Max-Age=(\d+)/.exec(cookie)?.[1]);
    expect(maxAge).toBeGreaterThan(3590);
    expect(maxAge).toBeLessThanOrEqual(3600);
    expect(cookie).not.toContain("Secure");
    expect(cookie).not.toContain("Domain=");
  });

  it("adds Secure over https, including behind a proxy", async () => {
    const { setSessionCookie } = await import("../../src/lib/sessionCookie");
    const viaProxy = fakeRes();
    setSessionCookie(fakeReq({ "x-forwarded-proto": "https, http" }), viaProxy, "tok", new Date(Date.now() + 1000));
    expect(viaProxy.appended[0]).toContain("Secure");
    const direct = fakeRes();
    setSessionCookie(fakeReq({}, true), direct, "tok", new Date(Date.now() + 1000));
    expect(direct.appended[0]).toContain("Secure");
  });

  it("never writes a negative Max-Age for an already expired session", async () => {
    const { setSessionCookie } = await import("../../src/lib/sessionCookie");
    const res = fakeRes();
    setSessionCookie(fakeReq(), res, "tok", new Date(Date.now() - 5000));
    expect(res.appended[0]).toContain("Max-Age=0");
  });

  it("uses SESSION_COOKIE_DOMAIN when valid, and the same domain when clearing", async () => {
    const { setSessionCookie, clearSessionCookie } = await import("../../src/lib/sessionCookie");
    process.env.SESSION_COOKIE_DOMAIN = ".Example.Test";
    const set = fakeRes();
    setSessionCookie(fakeReq(), set, "tok", new Date(Date.now() + 1000));
    expect(set.appended[0]).toContain("Domain=.example.test");
    const cleared = fakeRes();
    clearSessionCookie(fakeReq(), cleared);
    expect(cleared.appended[0]).toContain("Domain=.example.test");
    expect(cleared.appended[0]).toContain("Max-Age=0");
    expect(cleared.appended[0]).toMatch(/^synkrave_session=;/);
  });

  it("ignores an invalid SESSION_COOKIE_DOMAIN instead of breaking sign-in", async () => {
    const { setSessionCookie } = await import("../../src/lib/sessionCookie");
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const bad of ["not a domain", "evil.com; Path=/x", "localhost", "https://example.test"]) {
      process.env.SESSION_COOKIE_DOMAIN = bad;
      const res = fakeRes();
      setSessionCookie(fakeReq(), res, "tok", new Date(Date.now() + 1000));
      expect(res.appended[0]).not.toContain("Domain=");
    }
  });
});
