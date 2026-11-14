import { describe, expect, it } from "vitest";
import { KIND_LABEL, blueprintStats, slugify } from "../lib/blueprint-view";

describe("blueprintStats", () => {
  it("returns nothing when the blueprint is not an object", () => {
    expect(blueprintStats(null, "website")).toEqual([]);
    expect(blueprintStats([], "app")).toEqual([]);
  });

  it("counts website parts and treats missing lists as zero", () => {
    const site = { pages: [{}, {}], sections: [{}, {}, {}], forms: [{}] };
    expect(blueprintStats(site, "website")).toEqual([
      { label: "Pages", value: 2 },
      { label: "Sections", value: 3 },
      { label: "Forms", value: 1 },
      { label: "Integrations", value: 0 },
    ]);
  });

  it("counts a web platform by pages, sections, models and endpoints", () => {
    const doc = { pages: [{}, {}], sections: [{}], models: [{}, {}, {}], endpoints: [{}, {}] };
    expect(blueprintStats(doc, "web_platform")).toEqual([
      { label: "Pages", value: 2 },
      { label: "Sections", value: 1 },
      { label: "Models", value: 3 },
      { label: "Endpoints", value: 2 },
    ]);
  });

  it("gives an agent five stats including test cases", () => {
    const stats = blueprintStats({ eval_cases: [{}, {}] }, "agent");
    expect(stats).toHaveLength(5);
    expect(stats[4]).toEqual({ label: "Test cases", value: 2 });
  });

  it("uses the older format when there is no kind", () => {
    expect(blueprintStats({ entities: [{}], apis: [{}, {}] }, null)).toEqual([
      { label: "Entities", value: 1 },
      { label: "Endpoints", value: 2 },
      { label: "Pages", value: 0 },
      { label: "Flows", value: 0 },
    ]);
  });
});

describe("KIND_LABEL", () => {
  it("has a label for every kind", () => {
    expect(KIND_LABEL["website_app"]).toBe("Website + App");
    expect(KIND_LABEL["web_platform"]).toBe("Web Platform");
    expect(KIND_LABEL["agent"]).toBe("AI Agent");
  });
});

describe("slugify", () => {
  it("makes a lowercase dashed name", () => {
    expect(slugify("Hello World!")).toBe("hello-world");
  });

  it("removes accents and trims dashes", () => {
    expect(slugify("  --Caf\u00e9 D\u00e9j\u00e0 vu--  ")).toBe("cafe-deja-vu");
  });

  it("falls back to blueprint when nothing usable is left", () => {
    expect(slugify("")).toBe("blueprint");
    expect(slugify("!!!")).toBe("blueprint");
  });

  it("cuts to 48 characters without a trailing dash", () => {
    expect(slugify("a".repeat(60))).toBe("a".repeat(48));
    expect(slugify(`${"a".repeat(47)} b`)).toBe("a".repeat(47));
  });
});
