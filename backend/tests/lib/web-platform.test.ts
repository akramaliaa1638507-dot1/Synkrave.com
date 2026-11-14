import { describe, expect, it } from "vitest";
import { BLUEPRINT_KINDS } from "../../src/db/schema/blueprint-common";
import { KIND_COLLECTIONS, isUsableBlueprint, validateKindBlueprint } from "../../src/db/schema/blueprint-kinds";
import { checkBlueprintHealth } from "../../src/lib/blueprint-health";
import { buildProjectExport } from "../../src/lib/export-project";
import { assertKindGenerationReady, getKindGeneration } from "../../src/lib/kind-tools";
import { TEMPLATES, TEMPLATE_CATEGORIES } from "../../src/config/templates";

/** Pure tests: no database, no network. They cover the web_platform kind end to end. */

function platform(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    kind: "web_platform",
    schema_version: 2,
    revision: 1,
    app_name: "Iron Club",
    summary: "A gym website with a members area.",
    pages: [
      { id: "page_home", name: "Home", path: "/", title: "Iron Club" },
      { id: "page_dashboard", name: "Dashboard", path: "/dashboard", title: "Your dashboard" },
    ],
    sections: [
      { id: "sec_home_hero", page_id: "page_home", type: "hero", heading: "Train with us" },
      { id: "sec_dashboard_bookings", page_id: "page_dashboard", type: "content", heading: "Your bookings" },
    ],
    models: [
      {
        id: "model_booking",
        name: "Booking",
        fields: [
          { name: "class_name", type: "string" },
          { name: "starts_at", type: "datetime" },
        ],
      },
    ],
    endpoints: [
      { id: "api_list_bookings", method: "GET", path: "/api/bookings", model_id: "model_booking", auth: "user" },
      { id: "api_create_booking", method: "POST", path: "/api/bookings", model_id: "model_booking", auth: "user" },
    ],
    ...overrides,
  };
}

describe("web_platform kind", () => {
  it("is registered with its collections", () => {
    expect(BLUEPRINT_KINDS).toContain("web_platform");
    expect(KIND_COLLECTIONS.web_platform).toEqual(["pages", "sections", "forms", "models", "endpoints", "integrations"]);
  });

  it("accepts a valid document and fills the defaults", () => {
    const result = validateKindBlueprint(platform());
    expect(result.success).toBe(true);
    expect(result.kind).toBe("web_platform");
    const data = result.data as unknown as { stack: { login: string; web_rendering: string }; forms: unknown[] };
    expect(data.stack.login).toBe("email");
    expect(data.stack.web_rendering).toBe("ssr");
    expect(data.forms).toEqual([]);
  });

  it("drops screens and blocks, because this kind has none", () => {
    const result = validateKindBlueprint(platform({ screens: [{ id: "screen_home" }], blocks: [] }));
    expect(result.success).toBe(true);
    expect(result.data).not.toHaveProperty("screens");
  });

  it("rejects a section that points at a missing page", () => {
    const result = validateKindBlueprint(
      platform({ sections: [{ id: "sec_x", page_id: "page_missing", type: "hero" }] }),
    );
    expect(result.success).toBe(false);
    expect(result.issues.some((issue) => issue.message.includes("page_missing"))).toBe(true);
  });

  it("rejects a site without a home page", () => {
    const result = validateKindBlueprint(
      platform({ pages: [{ id: "page_dashboard", name: "Dashboard", path: "/dashboard", title: "Dash" }], sections: [] }),
    );
    expect(result.success).toBe(false);
  });

  it("rejects an endpoint that points at a missing model", () => {
    const result = validateKindBlueprint(
      platform({ endpoints: [{ id: "api_x", method: "GET", path: "/api/x", model_id: "model_missing" }] }),
    );
    expect(result.success).toBe(false);
    expect(result.issues.some((issue) => issue.message.includes("model_missing"))).toBe(true);
  });

  it("rejects the same method and path twice", () => {
    const endpoint = { method: "GET", path: "/api/bookings", model_id: "model_booking" };
    const result = validateKindBlueprint(
      platform({ endpoints: [{ id: "api_one", ...endpoint }, { id: "api_two", ...endpoint }] }),
    );
    expect(result.success).toBe(false);
  });

  it("needs pages, sections and models to count as usable", () => {
    const data = validateKindBlueprint(platform()).data;
    expect(data !== null && isUsableBlueprint(data)).toBe(true);
    const noModels = validateKindBlueprint(platform({ models: [], endpoints: [] })).data;
    expect(noModels !== null && isUsableBlueprint(noModels)).toBe(false);
  });
});

describe("web_platform generation tool", () => {
  it("builds with every other kind, so the boot check passes", () => {
    expect(() => assertKindGenerationReady()).not.toThrow();
  });

  it("asks for data and API but never for screens", () => {
    const generation = getKindGeneration("web_platform");
    const properties = generation.tool.input_schema.properties as Record<string, unknown>;
    expect(generation.toolName).toBe("emit_web_platform_blueprint");
    expect(Object.keys(properties)).toEqual(expect.arrayContaining(["pages", "sections", "models", "endpoints"]));
    expect(properties).not.toHaveProperty("screens");
    expect(properties).not.toHaveProperty("blocks");
    expect(properties).not.toHaveProperty("kind");
    expect(generation.tool.input_schema.required).toEqual(
      expect.arrayContaining(["app_name", "pages", "sections", "models", "endpoints"]),
    );
  });
});

describe("web_platform health check", () => {
  it("finds no error in a good document", () => {
    const data = validateKindBlueprint(platform()).data;
    expect(data).not.toBeNull();
    const report = checkBlueprintHealth(data as NonNullable<typeof data>);
    expect(report.kind).toBe("web_platform");
    expect(report.errors).toBe(0);
  });

  it("warns about a model no endpoint uses", () => {
    const data = validateKindBlueprint(
      platform({ models: [...(platform().models as unknown[]), { id: "model_member", name: "Member", fields: [] }] }),
    ).data;
    const report = checkBlueprintHealth(data as NonNullable<typeof data>);
    expect(report.issues.some((issue) => issue.code === "model_unused" && issue.itemId === "model_member")).toBe(true);
  });

  it("warns when sign-in is off but endpoints need a signed-in person", () => {
    const data = validateKindBlueprint(platform({ stack: { login: "none" } })).data;
    const report = checkBlueprintHealth(data as NonNullable<typeof data>);
    expect(report.issues.some((issue) => issue.code === "login_off_protected_endpoints")).toBe(true);
  });

  it("has no complaint about missing screens", () => {
    const data = validateKindBlueprint(platform()).data;
    const report = checkBlueprintHealth(data as NonNullable<typeof data>);
    expect(report.issues.some((issue) => issue.code === "no_screens" || issue.code === "no_blocks")).toBe(false);
  });
});

describe("web_platform export", () => {
  it("writes website docs and data docs, but no app screens", () => {
    const bundle = buildProjectExport({ projectName: "Iron Club", blueprint: validateKindBlueprint(platform()).data });
    const paths = bundle.files.map((file) => file.path);
    expect(bundle.kind).toBe("web_platform");
    expect(paths).toContain("docs/data-and-api.md");
    expect(paths).toContain("docs/design.md");
    expect(paths).toContain("docs/site-map.md");
    expect(paths).not.toContain("docs/app-screens.md");
    const design = bundle.files.find((file) => file.path === "docs/design.md");
    expect(design?.content).toContain("Node.js Express");
  });
});

describe("web_platform templates", () => {
  it("has a category that matches the kind, with ready-made templates", () => {
    const categoryIds = TEMPLATE_CATEGORIES.map((category) => category.id).sort();
    expect(categoryIds).toEqual([...BLUEPRINT_KINDS].sort());
    const ofKind = TEMPLATES.filter((template) => template.category === "web_platform");
    expect(ofKind.filter((template) => template.promptMode === "fixed").length).toBeGreaterThanOrEqual(3);
    expect(ofKind.filter((template) => template.promptMode === "freeform")).toHaveLength(1);
  });
});
