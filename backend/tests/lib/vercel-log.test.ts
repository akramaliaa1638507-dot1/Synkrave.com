import { describe, expect, it } from "vitest";
import { errorLinesOf } from "../../src/lib/vercel-api";

describe("errorLinesOf", () => {
  it("starts at the first error and reads both event shapes", () => {
    const lines = errorLinesOf([{ text: "Installing" }, { payload: { text: "Type error: x is not defined" } }, { text: "at page.tsx" }]);
    expect(lines).toEqual(["Type error: x is not defined", "at page.tsx"]);
  });

  it("stays short and copes with junk", () => {
    expect(errorLinesOf(null)).toEqual([]);
    expect(errorLinesOf([{ text: "error " + "a".repeat(9000) }]).join("").length).toBe(3000);
  });
});
