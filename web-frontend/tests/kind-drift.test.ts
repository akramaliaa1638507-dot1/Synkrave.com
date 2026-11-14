import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkBlueprint } from "../lib/blueprint-check";
import { KIND_LABEL, blueprintStats } from "../lib/blueprint-view";
import { CATEGORY_COPY } from "../lib/category-copy";

/**
 * Drift guard (Phase 4, step 5, option B).
 *
 * The backend decides which blueprint kinds exist. The website keeps its own hand-written copies
 * (types, labels, copy, checks). When a kind is added on the server and a copy here is forgotten,
 * the home screen can crash. These tests read the backend source as text and fail in CI the moment
 * the two lists differ. Tests run from the web-frontend folder, so the backend is one level up.
 */
const WEB_ROOT = process.cwd();
const BACKEND_SRC = path.resolve(WEB_ROOT, "..", "backend", "src");

function read(root: string, relative: string): string {
  return readFileSync(path.join(root, relative), "utf8");
}

/** The quoted words inside group 1 of the first match, sorted. */
function quoted(source: string, pattern: RegExp): string[] {
  const match = pattern.exec(source);
  if (match === null || match[1] === undefined) {
    throw new Error(`Could not find ${String(pattern)}. The source layout changed: update this test.`);
  }
  return [...match[1].matchAll(/"([a-z_]+)"/g)].map((item) => item[1] as string).sort();
}

const BACKEND_KINDS = quoted(
  read(BACKEND_SRC, "db/schema/blueprint-common.ts"),
  /export const BLUEPRINT_KINDS = \[([^\]]*)\] as const;/,
);

function backendCategoryIds(): string[] {
  const block = /export const TEMPLATE_CATEGORIES = \[([\s\S]*?)\] as const;/.exec(read(BACKEND_SRC, "config/template-types.ts"));
  if (block === null || block[1] === undefined) {
    throw new Error("Could not find TEMPLATE_CATEGORIES. The source layout changed: update this test.");
  }
  return [...block[1].matchAll(/\bid: "([a-z_]+)"/g)].map((item) => item[1] as string).sort();
}

describe("the website knows every kind the backend has", () => {
  it("finds the backend kinds", () => {
    expect(BACKEND_KINDS.length).toBeGreaterThanOrEqual(6);
    expect(BACKEND_KINDS).toContain("web_platform");
  });

  it("has the same BlueprintKind type (lib/api/templates.ts)", () => {
    expect(quoted(read(WEB_ROOT, "lib/api/templates.ts"), /export type BlueprintKind =([^;]*);/)).toEqual(BACKEND_KINDS);
  });

  it("asks the server to detect the same kinds (lib/api/detect-kind.ts)", () => {
    expect(quoted(read(WEB_ROOT, "lib/api/detect-kind.ts"), /const KINDS: readonly string\[\] = \[([^\]]*)\];/)).toEqual(BACKEND_KINDS);
  });

  it("gets exactly one template category per kind from the server", () => {
    expect(backendCategoryIds()).toEqual(BACKEND_KINDS);
  });

  it("has home screen copy for every kind and nothing extra (lib/category-copy.ts)", () => {
    expect(Object.keys(CATEGORY_COPY).sort()).toEqual(BACKEND_KINDS);
  });

  it("has a label for every kind (lib/blueprint-view.ts)", () => {
    for (const kind of BACKEND_KINDS) {
      expect(KIND_LABEL[kind], kind).toBeTruthy();
    }
  });

  it("shows result chips for every kind", () => {
    for (const kind of BACKEND_KINDS) {
      expect(blueprintStats({}, kind).length, kind).toBeGreaterThan(0);
    }
  });

  it("checks every kind without throwing", () => {
    for (const kind of BACKEND_KINDS) {
      expect(() => checkBlueprint({}, kind), kind).not.toThrow();
    }
  });
});
