import express, { type Express } from "express";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod/v4";
import { send } from "../helpers/server";
import { HttpError, asyncHandler, errorHandler, notFoundHandler } from "../../src/lib/http";
import { authEmailLimiter, buildLimiter } from "../../src/middleware/rateLimit";
import { requestId } from "../../src/middleware/requestId";

/**
 * Request ids, the shared error handler, rate limiting and the proxy setting. No database.
 * Most tests mount the real middleware on a small app of their own, so each behaviour is
 * checked in isolation; the last group checks how the real app is wired.
 */

const servers: http.Server[] = [];

async function listen(app: Express): Promise<string> {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  servers.push(server);
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

afterEach(async () => {
  while (servers.length > 0) {
    const server = servers.pop() as http.Server;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

const ENV_KEYS = ["RATE_LIMIT_IN_TESTS", "RATE_LIMIT_DISABLED", "AUTH_EMAIL_LIMIT", "TRUST_PROXY_HOPS"] as const;
const savedEnv: Record<string, string | undefined> = {};
for (const key of ENV_KEYS) savedEnv[key] = process.env[key];

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

beforeEach(() => {
  // logUnexpected prints every unexpected error. Keep the test output clean.
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("request ids", () => {
  async function appWithRoutes(): Promise<string> {
    const app = express();
    app.use(requestId);
    app.get("/ok", (_req, res) => {
      res.json({ ok: true });
    });
    app.use(notFoundHandler);
    app.use(errorHandler);
    return listen(app);
  }

  it("gives every response an X-Request-Id", async () => {
    const baseUrl = await appWithRoutes();
    const res = await send(baseUrl, "/ok");
    expect(res.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("gives different requests different ids", async () => {
    const baseUrl = await appWithRoutes();
    const a = await send(baseUrl, "/ok");
    const b = await send(baseUrl, "/ok");
    expect(a.headers["x-request-id"]).not.toBe(b.headers["x-request-id"]);
  });

  it("keeps a plain id sent by the caller", async () => {
    const baseUrl = await appWithRoutes();
    const res = await send(baseUrl, "/ok", { headers: { "x-request-id": "web-2026.10_abc-123" } });
    expect(res.headers["x-request-id"]).toBe("web-2026.10_abc-123");
  });

  it("replaces ids that are too short, too long or contain odd characters", async () => {
    const baseUrl = await appWithRoutes();
    for (const bad of ["short", "x".repeat(65), "has space in it", "semi;colon;12345"]) {
      const res = await send(baseUrl, "/ok", { headers: { "x-request-id": bad } });
      expect(res.headers["x-request-id"], bad).toMatch(/^[0-9a-f-]{36}$/);
    }
  });

  it("is present on a 404 too", async () => {
    const baseUrl = await appWithRoutes();
    const res = await send(baseUrl, "/missing");
    expect(res.status).toBe(404);
    expect(res.headers["x-request-id"]).toBeDefined();
  });
});

describe("error handler", () => {
  async function appThatFails(): Promise<string> {
    const app = express();
    app.use(requestId);
    app.get("/unexpected", () => {
      throw new Error("secret detail with SELECT * FROM users");
    });
    app.get("/upstream", asyncHandler(async () => {
      throw new HttpError(502, "generation_upstream_error", "The AI engine couldn't be reached.");
    }));
    app.get("/forbidden", () => {
      throw new HttpError(403, "forbidden", "Not allowed.");
    });
    app.get("/zod-uuid", () => {
      z.uuid().parse("not-a-uuid");
    });
    app.get("/zod-object", (req) => {
      z.object({ limit: z.coerce.number().int().min(1).max(100) }).parse(req.query);
    });
    app.post("/json", express.json(), (_req, res) => {
      res.json({ ok: true });
    });
    app.use(notFoundHandler);
    app.use(errorHandler);
    return listen(app);
  }

  it("answers an unexpected error with 500, the request id, and none of the error text", async () => {
    const baseUrl = await appThatFails();
    const res = await send(baseUrl, "/unexpected");

    expect(res.status).toBe(500);
    expect(res.json.error.code).toBe("internal_error");
    expect(res.json.error.id).toBe(res.headers["x-request-id"]);
    expect(res.text).not.toContain("SELECT");
    expect(res.text).not.toContain("secret detail");
  });

  it("adds the request id to server-side HttpErrors but not to client errors", async () => {
    const baseUrl = await appThatFails();
    const upstream = await send(baseUrl, "/upstream");
    const forbidden = await send(baseUrl, "/forbidden");

    expect(upstream.status).toBe(502);
    expect(upstream.json.error.id).toBe(upstream.headers["x-request-id"]);
    expect(forbidden.status).toBe(403);
    expect(forbidden.json.error).toEqual({ code: "forbidden", message: "Not allowed." });
  });

  it("turns a ZodError from schema.parse() into 400, not 500", async () => {
    const baseUrl = await appThatFails();

    const uuid = await send(baseUrl, "/zod-uuid");
    expect(uuid.status).toBe(400);
    expect(uuid.json.error.code).toBe("invalid_request");

    const query = await send(baseUrl, "/zod-object?limit=abc");
    expect(query.status).toBe(400);
    expect(query.json.error.code).toBe("invalid_request");
    expect(query.json.error.details[0]).toEqual({ path: "limit", message: expect.any(String) });
    expect(query.json.error).not.toHaveProperty("id");
  });

  it("still handles malformed JSON bodies as 400 invalid_json", async () => {
    const baseUrl = await appThatFails();
    const res = await send(baseUrl, "/json", { method: "POST", body: "{not json", headers: { "content-type": "application/json" } });
    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe("invalid_json");
  });
});

describe("rate limiter", () => {
  async function appWithLimiter(limit: number): Promise<string> {
    const app = express();
    app.use(
      buildLimiter({
        name: "unit",
        windowMs: 60_000,
        limit,
        key: (req) => req.get("x-key") ?? "same",
        appliesTo: (req) => req.method === "POST",
      }),
    );
    app.post("/act", (_req, res) => {
      res.json({ ok: true });
    });
    app.get("/read", (_req, res) => {
      res.json({ ok: true });
    });
    app.use(errorHandler);
    return listen(app);
  }

  it("does nothing under test unless switched on", async () => {
    const baseUrl = await appWithLimiter(1);
    for (let i = 0; i < 5; i += 1) {
      expect((await send(baseUrl, "/act", { method: "POST" })).status).toBe(200);
    }
  });

  it("answers 429 rate_limited with Retry-After once the limit is passed", async () => {
    process.env.RATE_LIMIT_IN_TESTS = "true";
    const baseUrl = await appWithLimiter(2);

    expect((await send(baseUrl, "/act", { method: "POST" })).status).toBe(200);
    expect((await send(baseUrl, "/act", { method: "POST" })).status).toBe(200);
    const blocked = await send(baseUrl, "/act", { method: "POST" });

    expect(blocked.status).toBe(429);
    expect(blocked.json.error.code).toBe("rate_limited");
    const wait = Number(blocked.headers["retry-after"]);
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThanOrEqual(60);
  });

  it("counts each key on its own", async () => {
    process.env.RATE_LIMIT_IN_TESTS = "true";
    const baseUrl = await appWithLimiter(1);

    expect((await send(baseUrl, "/act", { method: "POST", headers: { "x-key": "a" } })).status).toBe(200);
    expect((await send(baseUrl, "/act", { method: "POST", headers: { "x-key": "a" } })).status).toBe(429);
    expect((await send(baseUrl, "/act", { method: "POST", headers: { "x-key": "b" } })).status).toBe(200);
  });

  it("ignores requests the limiter does not apply to", async () => {
    process.env.RATE_LIMIT_IN_TESTS = "true";
    const baseUrl = await appWithLimiter(1);

    for (let i = 0; i < 4; i += 1) {
      expect((await send(baseUrl, "/read")).status).toBe(200);
    }
    expect((await send(baseUrl, "/act", { method: "POST" })).status).toBe(200);
  });

  it("can be switched off with RATE_LIMIT_DISABLED", async () => {
    process.env.RATE_LIMIT_IN_TESTS = "true";
    process.env.RATE_LIMIT_DISABLED = "true";
    const baseUrl = await appWithLimiter(1);

    for (let i = 0; i < 4; i += 1) {
      expect((await send(baseUrl, "/act", { method: "POST" })).status).toBe(200);
    }
  });
});

describe("per-email sign-in limit", () => {
  async function loginApp(): Promise<string> {
    const app = express();
    app.use(express.json());
    app.post("/login", authEmailLimiter, (_req, res) => {
      res.json({ ok: true });
    });
    app.use(errorHandler);
    return listen(app);
  }

  const login = (baseUrl: string, body: object) => send(baseUrl, "/login", { method: "POST", body });

  it("limits one email however it is written, and leaves other emails alone", async () => {
    process.env.RATE_LIMIT_IN_TESTS = "true";
    process.env.AUTH_EMAIL_LIMIT = "2";
    const baseUrl = await loginApp();

    expect((await login(baseUrl, { email: "Victim.One@Example.test" })).status).toBe(200);
    expect((await login(baseUrl, { email: " victim.one@example.test " })).status).toBe(200);
    const blocked = await login(baseUrl, { email: "VICTIM.ONE@example.test" });
    expect(blocked.status).toBe(429);
    expect(blocked.json.error.code).toBe("rate_limited");

    expect((await login(baseUrl, { email: "someone.else@example.test" })).status).toBe(200);
  });

  it("does not count requests that have no usable email", async () => {
    process.env.RATE_LIMIT_IN_TESTS = "true";
    process.env.AUTH_EMAIL_LIMIT = "1";
    const baseUrl = await loginApp();

    for (const body of [{}, { email: 42 }, { email: "" }, { password: "x" }]) {
      expect((await login(baseUrl, body)).status).toBe(200);
      expect((await login(baseUrl, body)).status).toBe(200);
    }
  });

  it("follows AUTH_EMAIL_LIMIT as it changes", async () => {
    process.env.RATE_LIMIT_IN_TESTS = "true";
    process.env.AUTH_EMAIL_LIMIT = "1";
    const baseUrl = await loginApp();

    expect((await login(baseUrl, { email: "limit.change@example.test" })).status).toBe(200);
    expect((await login(baseUrl, { email: "limit.change@example.test" })).status).toBe(429);
    process.env.AUTH_EMAIL_LIMIT = "5";
    expect((await login(baseUrl, { email: "limit.change@example.test" })).status).toBe(200);
  });
});

describe("the real app", () => {
  async function loadApp(hops?: string) {
    vi.resetModules();
    if (hops === undefined) delete process.env.TRUST_PROXY_HOPS;
    else process.env.TRUST_PROXY_HOPS = hops;
    return (await import("../../src/app")).default;
  }

  it("sends a request id and lets the browser read it", async () => {
    const app = await loadApp();
    const baseUrl = await listen(app);

    const res = await send(baseUrl, "/api/does-not-exist", { headers: { origin: "https://synkrave.com" } });

    expect(res.status).toBe(404);
    expect(res.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.headers["access-control-expose-headers"]).toMatch(/X-Request-Id/i);
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  it("trusts one proxy by default and reads TRUST_PROXY_HOPS", async () => {
    expect((await loadApp()).get("trust proxy")).toBe(1);
    expect((await loadApp("2")).get("trust proxy")).toBe(2);
    expect((await loadApp("0")).get("trust proxy")).toBe(0);
    expect((await loadApp("abc")).get("trust proxy")).toBe(1);
    expect((await loadApp("-1")).get("trust proxy")).toBe(1);
  });

  it("with one trusted proxy, req.ip is the address the proxy saw, and a spoofed left-hand value is ignored", async () => {
    const real = await loadApp();
    const probe = express();
    probe.set("trust proxy", real.get("trust proxy"));
    probe.get("/ip", (req, res) => {
      res.json({ ip: req.ip });
    });
    const baseUrl = await listen(probe);

    const res = await send(baseUrl, "/ip", { headers: { "x-forwarded-for": "6.6.6.6, 203.0.113.9" } });

    expect(res.json.ip).toBe("203.0.113.9");
  });
});
