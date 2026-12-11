import type { CodeGenerator } from "../../src/codegen/generator";
import { saveBuildSpec } from "../../src/codegen/spec-store";
import { validateBuildSpec, type BuildSpecKind } from "../../src/codegen/spec-schema";

/** Shared by the Mode A pipeline and route tests (phase 10). Nothing here calls a model. */

export const STUB_PAGE = "export default function Page() {\n  return <main>Home</main>;\n}\n";
export const STUB_ABOUT = "export default function About() {\n  return <main>About</main>;\n}\n";

export function stubGenerator(overrides: Partial<CodeGenerator> = {}): CodeGenerator {
  return {
    target: "web",
    systemPrompt: () => "Stub rules. Write complete files.",
    scaffold: () => ({ "package.json": '{ "name": "stub" }' }),
    plan: () => [
      { key: "home", title: "Home page", paths: ["app/page.tsx"], instructions: "Write the home page." },
      { key: "about", title: "About page", paths: ["app/about/page.tsx"], instructions: "Write the about page." },
    ],
    ...overrides,
  };
}

export function goodSpecFor(kind: BuildSpecKind = "website") {
  const result = validateBuildSpec(kind, {
    app_name: "Flour and Salt",
    summary: "A bakery site.",
    views: [{ id: "view_home", title: "Home", purpose: "Welcome", elements: ["Hero"] }],
    data_types: [],
    features: [{ id: "feat_menu", title: "Menu", description: "Shows the menu.", view_ids: ["view_home"] }],
    style: { mood: "warm" },
    accounts: { needs_login: false },
  });
  if (!result.success) throw new Error("test spec is not valid");
  return result.spec;
}

export async function seedReadySpec(userId: string, kind: BuildSpecKind = "website") {
  return saveBuildSpec({
    userId,
    kind,
    prompt: "A website for a small neighbourhood bakery.",
    model: "test-model",
    inputTokens: 10,
    outputTokens: 20,
    spec: goodSpecFor(kind),
  });
}

export const usage = (inputTokens: number, outputTokens: number) => ({ inputTokens, outputTokens, cacheWriteTokens: 0, cacheReadTokens: 0 });
