import { describe, expect, it } from "vitest";
import { isProtectedPath } from "../../src/codegen/edit-ops";
import { EXPO_ACCOUNT_PATHS } from "../../src/codegen/generators/expo-accounts";
import { expoScaffold } from "../../src/codegen/generators/expo-scaffold";
import { validateExpoFiles } from "../../src/codegen/generators/expo-validate";
import { validateBuildSpec, type BuildSpecKind } from "../../src/codegen/spec-schema";
import { errorsOf, validateFileSet } from "../../src/codegen/validate-files";

function spec(kind: BuildSpecKind) {
  const result = validateBuildSpec(kind, {
    app_name: "Bookings",
    summary: "A small booking service with saved bookings for each visitor.",
    views: [{ id: "view_home", title: "Home", purpose: "Welcome", elements: ["Heading"] }],
    data_types: [{ id: "data_booking", name: "Booking", fields: [{ name: "Date", type: "date" }], sample_rows: 3 }],
    features: [{ id: "feat_book", title: "Book", description: "Save a booking.", view_ids: ["view_home"] }],
    style: { mood: "calm" },
    accounts: { needs_login: true },
  });
  if (!result.success) throw new Error(result.issues.join("; "));
  return result.spec;
}

describe("generated mobile app accounts", () => {
  it("are added for website and app builds only", () => {
    for (const path of EXPO_ACCOUNT_PATHS) {
      expect(expoScaffold(spec("website_app"))[path]).toBeDefined();
      expect(expoScaffold(spec("app"))[path]).toBeUndefined();
    }
  });

  it("pass the file checks and cannot be edited by chat", () => {
    const files = Object.entries(expoScaffold(spec("website_app"))).map(([path, content]) => ({ path, content }));
    expect(errorsOf(validateFileSet(files))).toEqual([]);
    expect(errorsOf(validateExpoFiles(files, spec("website_app")))).toEqual([]);
    for (const path of EXPO_ACCOUNT_PATHS) expect(isProtectedPath("expo", path)).toBe(true);
  });
});
