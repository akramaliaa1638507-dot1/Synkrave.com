import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * The configurable parts of the trusted-origin list (src/lib/allowedOrigins.ts): the preview
 * pattern's team slug, switching previews off, and the start-up warning about localhost.
 * The basic rules are covered in origins-and-cookies.test.ts.
 */

const ENV_KEYS = [
  "FRONTEND_URL",
  "CORS_ORIGIN",
  "ALLOW_LOCALHOST_ORIGINS",
  "PREVIEW_ORIGIN_TEAM_SLUG",
  "PREVIEW_ORIGINS",
  "NODE_ENV",
] as const;
type Key = (typeof ENV_KEYS)[number];

const saved: Record<string, string | undefined> = {};
for (const key of ENV_KEYS) saved[key] = process.env[key];

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

async function loadOrigins(env: Partial<Record<Key, string>> = {}) {
  vi.resetModules();
  for (const key of ENV_KEYS) {
    if (key !== "NODE_ENV") delete process.env[key];
  }
  for (const [key, value] of Object.entries(env)) process.env[key] = value;
  return import("../../src/lib/allowedOrigins");
}

const DEFAULT_TEAM = "akinvestglobaltradex786818-creators-projects";
const preview = (project: string, team: string) => `https://${project}-${team}.vercel.app`;

describe("preview origins", () => {
  it("trust this team's synkrave-* previews by default", async () => {
    const { isKnownOrigin } = await loadOrigins();
    expect(isKnownOrigin(preview("synkrave-web-git-next-migration", DEFAULT_TEAM))).toBe(true);
    expect(isKnownOrigin(preview("synkrave-abc123", DEFAULT_TEAM))).toBe(true);
  });

  it("do not trust another team, or a project that is not named synkrave-*", async () => {
    const { isKnownOrigin } = await loadOrigins();
    expect(isKnownOrigin(preview("synkrave-web", "someone-elses-projects"))).toBe(false);
    expect(isKnownOrigin(preview("evil-web", DEFAULT_TEAM))).toBe(false);
    expect(isKnownOrigin("http://synkrave-web-" + DEFAULT_TEAM + ".vercel.app")).toBe(false);
    expect(isKnownOrigin(preview("synkrave-web", DEFAULT_TEAM) + ".evil.example")).toBe(false);
  });

  it("follow PREVIEW_ORIGIN_TEAM_SLUG when it is set", async () => {
    const { isKnownOrigin } = await loadOrigins({ PREVIEW_ORIGIN_TEAM_SLUG: "my-new-team" });
    expect(isKnownOrigin(preview("synkrave-web", "my-new-team"))).toBe(true);
    expect(isKnownOrigin(preview("synkrave-web", DEFAULT_TEAM))).toBe(false);
  });

  it("ignore a slug that is not plain letters, digits and dashes, and fall back to the default", async () => {
    for (const bad of ["Bad Slug!", "has.dot", ".*", "a|b", "-leading", "trailing-", "x/y"]) {
      const { isKnownOrigin } = await loadOrigins({ PREVIEW_ORIGIN_TEAM_SLUG: bad });
      expect(isKnownOrigin(preview("synkrave-web", DEFAULT_TEAM)), bad).toBe(true);
      expect(isKnownOrigin("https://synkrave-web-anything.vercel.app"), bad).toBe(false);
    }
  });

  it("can be switched off entirely, while listed origins keep working", async () => {
    const { isKnownOrigin } = await loadOrigins({
      PREVIEW_ORIGINS: "false",
      CORS_ORIGIN: "https://app.synkrave.com",
    });
    expect(isKnownOrigin(preview("synkrave-web", DEFAULT_TEAM))).toBe(false);
    expect(isKnownOrigin("https://app.synkrave.com")).toBe(true);
    expect(isKnownOrigin("https://synkrave.com")).toBe(true);
  });
});

describe("warnIfLocalhostTrusted", () => {
  it("warns once in production when localhost is still trusted", async () => {
    process.env.NODE_ENV = "production";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { warnIfLocalhostTrusted } = await loadOrigins({ NODE_ENV: "production" });

    warnIfLocalhostTrusted();

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain("ALLOW_LOCALHOST_ORIGINS=false");
  });

  it("is quiet in production once localhost is switched off", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { warnIfLocalhostTrusted } = await loadOrigins({ NODE_ENV: "production", ALLOW_LOCALHOST_ORIGINS: "false" });

    warnIfLocalhostTrusted();

    expect(warn).not.toHaveBeenCalled();
  });

  it("is quiet outside production", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { warnIfLocalhostTrusted } = await loadOrigins({ NODE_ENV: "development" });

    warnIfLocalhostTrusted();

    expect(warn).not.toHaveBeenCalled();
  });
});
