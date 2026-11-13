import { describe, expect, it } from "vitest";
import { diffBlueprints } from "../lib/blueprint-diff";

describe("diffBlueprints", () => {
  it("returns nothing when either side is not an object", () => {
    expect(diffBlueprints(null, {})).toEqual([]);
    expect(diffBlueprints({}, "text")).toEqual([]);
    expect(diffBlueprints([], [])).toEqual([]);
  });

  it("returns nothing when both sides are the same", () => {
    const doc = { app_name: "Shop", pages: [{ id: "page_home", name: "Home" }] };
    expect(diffBlueprints(doc, doc)).toEqual([]);
  });

  it("marks an added list item with +", () => {
    const before = { pages: [{ id: "page_home", name: "Home" }] };
    const after = {
      pages: [
        { id: "page_home", name: "Home" },
        { id: "page_pricing", name: "Pricing" },
      ],
    };
    expect(diffBlueprints(before, after)).toEqual([{ sign: "+", text: "pages: Pricing" }]);
  });

  it("marks a removed list item with -", () => {
    const before = {
      pages: [
        { id: "page_home", name: "Home" },
        { id: "page_pricing", name: "Pricing" },
      ],
    };
    const after = { pages: [{ id: "page_home", name: "Home" }] };
    expect(diffBlueprints(before, after)).toEqual([{ sign: "-", text: "pages: Pricing" }]);
  });

  it("marks a changed list item with ~ and uses the new name", () => {
    const before = { pages: [{ id: "page_about", name: "About" }] };
    const after = { pages: [{ id: "page_about", name: "About us" }] };
    expect(diffBlueprints(before, after)).toEqual([{ sign: "~", text: "pages: About us" }]);
  });

  it("writes a changed top level value as ~ with spaces instead of underscores", () => {
    expect(diffBlueprints({ app_name: "A" }, { app_name: "B" })).toEqual([{ sign: "~", text: "app name" }]);
  });

  it("falls back to a single ~ line when list items have no ids", () => {
    expect(diffBlueprints({ tags: ["a"] }, { tags: ["a", "b"] })).toEqual([{ sign: "~", text: "tags" }]);
  });

  it("names an item by title, heading, rule or id when it has no name", () => {
    const lines = diffBlueprints(
      { things: [] },
      { things: [{ id: "x1", title: "A title" }, { id: "x2" }] },
    );
    expect(lines).toEqual([
      { sign: "+", text: "things: A title" },
      { sign: "+", text: "things: x2" },
    ]);
  });

  it("cuts a long name to 60 characters", () => {
    const name = "n".repeat(70);
    const lines = diffBlueprints({ pages: [] }, { pages: [{ id: "p1", name }] });
    expect(lines).toEqual([{ sign: "+", text: `pages: ${"n".repeat(57)}...` }]);
  });

  it("stops at 30 lines and says how many more there are", () => {
    const items = Array.from({ length: 35 }, (_, index) => ({ id: `item_${index}`, name: `Item ${index}` }));
    const lines = diffBlueprints({ items: [] }, { items });
    expect(lines).toHaveLength(31);
    expect(lines[30]).toEqual({ sign: "~", text: "5 more changes" });
  });
});
