import { describe, expect, it, vi } from "vitest";
import { buildPostgresOptions } from "../../src/db/client";

/** Connection settings for Neon: no prepared statements (pooler) and verified TLS. */

const NEON_POOLED = "postgresql://user:pass@ep-cool-name-123456-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require";

describe("buildPostgresOptions", () => {
  it("turns prepared statements off so the Neon pooler works", () => {
    expect(buildPostgresOptions(NEON_POOLED, {}).prepare).toBe(false);
  });

  it("verifies the database certificate for a remote host", () => {
    expect(buildPostgresOptions(NEON_POOLED, {}).ssl).toEqual({ rejectUnauthorized: true });
  });

  it("uses no TLS for localhost, 127.0.0.1 and ::1", () => {
    for (const url of [
      "postgres://u:p@localhost:5432/db",
      "postgres://u:p@127.0.0.1:5432/db",
      "postgres://u:p@[::1]:5432/db",
    ]) {
      expect(buildPostgresOptions(url, {}).ssl).toBe(false);
    }
  });

  it("does not treat a remote host that merely contains 'localhost' in its name as local", () => {
    const url = "postgres://u:p@localhost.evil.example:5432/db";
    expect(buildPostgresOptions(url, {}).ssl).toEqual({ rejectUnauthorized: true });
  });

  it("keeps the single-connection serverless settings", () => {
    const options = buildPostgresOptions(NEON_POOLED, {});
    expect(options.max).toBe(1);
    expect(options.idle_timeout).toBe(10);
    expect(options.connect_timeout).toBe(10);
  });

  it("restores the old no-verification behaviour only when DB_SSL_MODE=insecure, with a warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(buildPostgresOptions(NEON_POOLED, { DB_SSL_MODE: "insecure" }).ssl).toEqual({ rejectUnauthorized: false });
    expect(warn).toHaveBeenCalled();
    expect(buildPostgresOptions(NEON_POOLED, { DB_SSL_MODE: "something-else" }).ssl).toEqual({ rejectUnauthorized: true });
  });

  it("does not let DB_SSL_MODE weaken or enable TLS for localhost", () => {
    expect(buildPostgresOptions("postgres://u:p@localhost/db", { DB_SSL_MODE: "insecure" }).ssl).toBe(false);
  });
});
