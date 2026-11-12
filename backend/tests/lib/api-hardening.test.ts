import express, { type Express } from "express";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { send } from "../helpers/server";
import { errorHandler, notFoundHandler } from "../../src/lib/http";
import { providerActionLimiter, providerStatusLimiter } from "../../src/middleware/rateLimit";
import { apiSecurityHeaders } from "../../src/middleware/securityHeaders";

/**
 * Step 10 hardening: default API headers, the rate limits on routes that call GitHub, Bitbucket
 * and Vercel, and the guarantee that the big photo body is only read for a signed-in person.
 * No database.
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

const ENV_KEYS = ["RATE_LIMIT_IN_TESTS", "PROVIDER_ACTION_LIMIT", "PROVIDER_STATUS_LIMIT"] as const;
const savedEnv: Record<string, string | undefined> = {};
for (const key of ENV_KEYS) savedEnv[key] = process.env[key];

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("default API headers", () => {
  it("sets nosniff, no-referrer and no-store, and lets a route set its own Cache-Control", async () => {
    const app = express();
    app.use(apiSecurityHeaders);
    app.get("/plain", (_req, res) => {
      res.json({ ok: true });
    });
    app.get("/own", (_req, res) => {
      res.setHeader("Cache-Control", "private, max-age=60");
      res.json({ ok: true });
    });
    const baseUrl = await listen(app);

    const plain = await send(baseUrl, "/plain");
    expect(plain.headers["x-content-type-options"]).toBe("nosniff");
    expect(plain.headers["referrer-policy"]).toBe("no-referrer");
    expect(plain.headers["cache-control"]).toBe("no-store");

    const own = await send(baseUrl, "/own");
    expect(own.headers["cache-control"]).toBe("private, max-age=60");
    expect(own.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("is on the real app, errors included", async () => {
    vi.resetModules();
    const app = (await import("../../src/app")).default;
    const baseUrl = await listen(app);

    const res = await send(baseUrl, "/api/does-not-exist");
    expect(res.status).toBe(404);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["referrer-policy"]).toBe("no-referrer");
    expect(res.headers["cache-control"]).toBe("no-store");
  });
});

describe("provider rate limits", () => {
  async function appWith(limiter: express.RequestHandler): Promise<string> {
    const app = express();
    app.set("trust proxy", 1);
    app.post("/act", limiter, (_req, res) => {
      res.json({ ok: true });
    });
    app.use(notFoundHandler);
    app.use(errorHandler);
    return listen(app);
  }

  it("stops connect, push and deploy requests after PROVIDER_ACTION_LIMIT", async () => {
    process.env.RATE_LIMIT_IN_TESTS = "true";
    process.env.PROVIDER_ACTION_LIMIT = "2";
    const baseUrl = await appWith(providerActionLimiter);

    expect((await send(baseUrl, "/act", { method: "POST", body: {} })).status).toBe(200);
    expect((await send(baseUrl, "/act", { method: "POST", body: {} })).status).toBe(200);
    const blocked = await send(baseUrl, "/act", { method: "POST", body: {} });
    expect(blocked.status).toBe(429);
    expect(blocked.json.error.code).toBe("rate_limited");
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
  });

  it("stops deploy status checks after PROVIDER_STATUS_LIMIT, separately from the action limit", async () => {
    process.env.RATE_LIMIT_IN_TESTS = "true";
    process.env.PROVIDER_STATUS_LIMIT = "1";
    const baseUrl = await appWith(providerStatusLimiter);

    expect((await send(baseUrl, "/act", { method: "POST", body: {} })).status).toBe(200);
    expect((await send(baseUrl, "/act", { method: "POST", body: {} })).status).toBe(429);
  });
});

describe("photo reading body", () => {
  it("answers 401 to a stranger before the body is read, even when the body is not valid JSON", async () => {
    vi.resetModules();
    const app = (await import("../../src/app")).default;
    const baseUrl = await listen(app);

    const res = await send(baseUrl, "/api/generate/read-images", { method: "POST", body: "{this is not json" });
    expect(res.status).toBe(401);
  });

  it("still answers 400 for a bad body on another route (the body is parsed there)", async () => {
    vi.resetModules();
    const app = (await import("../../src/app")).default;
    const baseUrl = await listen(app);

    const res = await send(baseUrl, "/api/auth/login", { method: "POST", body: "{this is not json" });
    expect(res.status).toBe(400);
  });
});

describe("compressed request bodies (CVE-2026-111181)", () => {
  /** A valid gzip member, then a zero byte and filler: the payload that crashes body-parser 1.20.8 and older. */
  async function sendCrashPayload(baseUrl: string): Promise<{ status: number; text: string }> {
    const { gzipSync } = await import("node:zlib");
    const body = Buffer.concat([gzipSync(Buffer.from("{}")), Buffer.from([0x00]), Buffer.alloc(100 * 1024, 0x58)]);
    const url = new URL("/api/auth/login", baseUrl);
    return new Promise<{ status: number; text: string }>((resolve, reject) => {
      const request = http.request(
        url,
        { method: "POST", headers: { "content-type": "application/json", "content-encoding": "gzip", "content-length": String(body.length) } },
        (response) => {
          const chunks: Buffer[] = [];
          response.on("data", (chunk: Buffer) => chunks.push(chunk));
          response.on("end", () => resolve({ status: response.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") }));
        },
      );
      request.on("error", reject);
      request.end(body);
    });
  }

  it("refuses a compressed body with 415 and the server keeps running", async () => {
    vi.resetModules();
    const app = (await import("../../src/app")).default;
    const baseUrl = await listen(app);

    const refused = await sendCrashPayload(baseUrl);
    expect(refused.status).toBe(415);
    expect(JSON.parse(refused.text).error.code).toBe("unsupported_encoding");
    // A process that crashed could not answer this.
    const health = await send(baseUrl, "/api/health");
    expect(health.status).toBe(200);
  });
});
