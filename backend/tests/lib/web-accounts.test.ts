import { describe, expect, it } from "vitest";
import { isProtectedPath } from "../../src/codegen/edit-ops";
import { ACCOUNT_PATHS, accountFiles } from "../../src/codegen/generators/web-accounts";
import { webScaffold } from "../../src/codegen/generators/web-scaffold";
import { validateWebFiles } from "../../src/codegen/generators/web-validate";
import { validateBuildSpec } from "../../src/codegen/spec-schema";
import { errorsOf, validateFileSet } from "../../src/codegen/validate-files";

function spec(needsLogin: boolean) {
  const result = validateBuildSpec("website", {
    app_name: "Bookings",
    summary: "A small booking site with saved bookings for each visitor.",
    views: [{ id: "view_home", title: "Home", purpose: "Welcome", elements: ["Heading"] }],
    data_types: [{ id: "data_booking", name: "Booking", fields: [{ name: "Date", type: "date" }], sample_rows: 3 }],
    features: [{ id: "feat_book", title: "Book", description: "Save a booking.", view_ids: ["view_home"] }],
    style: { mood: "calm" },
    accounts: { needs_login: needsLogin },
  });
  if (!result.success) throw new Error(result.issues.join("; "));
  return result.spec;
}

describe("generated sites with accounts", () => {
  it("adds the account files only when the spec needs sign-in", () => {
    for (const path of ACCOUNT_PATHS) {
      expect(webScaffold(spec(true))[path]).toBeDefined();
      expect(webScaffold(spec(false))[path]).toBeUndefined();
    }
    expect(Object.keys(accountFiles(spec(true))).sort()).toEqual([...ACCOUNT_PATHS].sort());
  });

  it("passes the file checks and cannot be edited by chat", () => {
    const files = Object.entries(webScaffold(spec(true))).map(([path, content]) => ({ path, content }));
    expect(errorsOf(validateFileSet(files))).toEqual([]);
    expect(errorsOf(validateWebFiles(files, spec(true)))).toEqual([]);
    for (const path of ACCOUNT_PATHS) expect(isProtectedPath("web", path)).toBe(path !== ".env.example");
  });
});
