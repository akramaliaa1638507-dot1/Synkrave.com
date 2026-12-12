import http from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
// A plain JavaScript script (no types). Vitest does not type check tests, and tsc only checks src.
import { boundedInt, hiddenVerdict, loadVerdict, main, percentile, rateLimitVerdict, summarize } from "../../scripts/load-check.mjs";

/** Phase 21, part 2: the free load and failure check. The end-to-end cases use a small server on this machine. */

describe("arithmetic", () => {
  it("works out percentiles", () => {
    expect(percentile([], 95)).toBe(0);
    expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3);
    expect(percentile(Array.from({ length: 100 }, (_, i) => i + 1), 95)).toBe(95);
  });

  it("counts network failures and 5xx as errors, 429 apart", () => {
    const s = summarize([{ status: 200, ms: 10 }, { status: 0, ms: 15000 }, { status: 503, ms: 20 }, { status: 429, ms: 5 }]);
    expect(s).toMatchObject({ total: 4, ok: 1, errors: 2, limited: 1 });
    expect(s.max).toBe(20);
  });

  it("bounds the request counts", () => {
    expect(boundedInt("100000", 300, 1, 2000)).toBe(2000);
    expect(boundedInt("abc", 300, 1, 2000)).toBe(300);
    expect(boundedInt("0", 300, 1, 2000)).toBe(300);
    expect(boundedInt(undefined, 20, 1, 50)).toBe(20);
  });
});

describe("verdicts", () => {
  const base = { total: 100, ok: 100, errors: 0, limited: 0, errorRate: 0, limitedShare: 0, p50: 50, p95: 100, max: 200 };

  it("passes a fast clean run and fails a slow or broken one", () => {
    expect(loadVerdict(base, 1500)).toBe("pass");
    expect(loadVerdict({ ...base, p95: 2000 }, 1500)).toBe("fail");
    expect(loadVerdict({ ...base, errors: 2, errorRate: 0.02 }, 1500)).toBe("fail");
  });

  it("calls a run blocked by a firewall unclear, not passed", () => {
    expect(loadVerdict({ ...base, limited: 80, limitedShare: 0.8 }, 1500)).toBe("inconclusive");
  });

  it("wants Mode A to look absent and sign-ins to meet a limit", () => {
    expect(hiddenVerdict([404, 401])).toBe("pass");
    expect(hiddenVerdict([404, 200])).toBe("fail");
    expect(rateLimitVerdict([401, 401, 429])).toBe("pass");
    expect(rateLimitVerdict([401, 401])).toBe("warning");
    expect(rateLimitVerdict([401, 500])).toBe("fail");
  });
});

async function withServer(handler: http.RequestListener, run: (base: string) => Promise<void>) {
  const server = http.createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const quiet = async <T>(fn: () => Promise<T>): Promise<T> => {
  const log = console.log;
  console.log = () => undefined;
  try {
    return await fn();
  } finally {
    console.log = log;
  }
};

describe("end to end", () => {
  it("refuses an address that is not https", async () => {
    expect(await quiet(() => main("http://example.com"))).toBe(2);
  });

  it("passes against a healthy server", async () => {
    let logins = 0;
    await withServer(
      (req, res) => {
        if (req.url === "/api/auth/login") {
          logins += 1;
          res.statusCode = logins > 10 ? 429 : 401;
        } else if (req.url === "/api/build/pricing") {
          res.statusCode = 404;
        }
        res.end("{}");
      },
      async (base) => {
        expect(await quiet(() => main(base, { healthCount: 30, concurrency: 5 }))).toBe(0);
      },
    );
  });

  it("fails when the server errors or shows Mode A to a stranger", async () => {
    await withServer(
      (req, res) => {
        res.statusCode = req.url === "/api/health" ? 500 : 200;
        res.end("{}");
      },
      async (base) => {
        expect(await quiet(() => main(base, { healthCount: 30, concurrency: 5 }))).toBe(1);
      },
    );
  });
});
