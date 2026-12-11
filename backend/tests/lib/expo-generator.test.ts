import ts from "typescript";
import { describe, expect, it } from "vitest";
import { checkPlan } from "../../src/codegen/generator";
import { expoGenerator } from "../../src/codegen/generators/expo";
import { expoRoutesFor, schemeOf, VISIBLE_TABS } from "../../src/codegen/generators/expo-names";
import { expoPlan } from "../../src/codegen/generators/expo-plan";
import { appJson, expoScaffold, layoutFile, packageJson } from "../../src/codegen/generators/expo-scaffold";
import { validateExpoFiles } from "../../src/codegen/generators/expo-validate";
import { registerBuiltinGenerators } from "../../src/codegen/generators";
import { clearGenerators, getGenerator } from "../../src/codegen/generator";
import { validateBuildSpec, type StoredBuildSpec } from "../../src/codegen/spec-schema";
import { errorsOf, isSafePath, validateFileSet, type GeneratedFile } from "../../src/codegen/validate-files";

/**
 * The Expo generator (phase 14), pure parts. Nothing here calls a model or runs npm or Expo. What these
 * tests cannot show: that Expo bundles the result. That is the job of the preview, a later phase.
 */

const view = (n: string, title = `View ${n}`) => ({ id: `view_${n}`, title, purpose: `Purpose of ${n}`, elements: ["List", "Button"] });

function specWith(overrides: Record<string, unknown> = {}): StoredBuildSpec {
  const result = validateBuildSpec("app", {
    app_name: "Habit Tracker",
    summary: "Track daily habits and see the last seven days.",
    views: [view("today", "Today"), view("add", "Add habit"), view("progress", "Progress")],
    data_types: [{ id: "data_habit", name: "Habit", fields: [{ name: "Name", type: "text" }, { name: "Goal", type: "choice" }], sample_rows: 3 }],
    features: [
      { id: "feat_complete", title: "Tap to complete", description: "Tapping a habit marks it done today.", view_ids: ["view_today"] },
      { id: "feat_bars", title: "Weekly bars", description: "Seven simple bars.", view_ids: ["view_progress"] },
    ],
    style: { mood: "calm", primary_color: "#0f766e" },
    accounts: { needs_login: false },
    ...overrides,
  });
  if (!result.success) throw new Error(`test spec invalid: ${result.issues.join("; ")}`);
  return result.spec;
}

const asFiles = (map: Record<string, string>): GeneratedFile[] => Object.entries(map).map(([path, content]) => ({ path, content }));

function syntaxErrors(path: string, content: string): string[] {
  if (!/\.(?:ts|tsx)$/.test(path)) return [];
  const out = ts.transpileModule(content, {
    fileName: path,
    reportDiagnostics: true,
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  });
  return (out.diagnostics ?? []).map((d) => `${path}: ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`);
}

describe("screens and routes", () => {
  it("maps the first view to index and the others to their own file", () => {
    expect(expoRoutesFor(specWith()).map((r) => [r.name, r.href, r.file])).toEqual([
      ["index", "/", "app/index.tsx"],
      ["add", "/add", "app/add.tsx"],
      ["progress", "/progress", "app/progress.tsx"],
    ]);
  });

  it("adds a demo sign-in screen when accounts are asked for and no view is one", () => {
    const routes = expoRoutesFor(specWith({ accounts: { needs_login: true } }));
    expect(routes[routes.length - 1]).toEqual({ viewId: "demo_login", title: "Sign in", name: "login", href: "/login", file: "app/login.tsx" });
    const own = expoRoutesFor(specWith({ accounts: { needs_login: true }, views: [view("today", "Today"), view("login", "Sign in")], features: [{ id: "feat_a", title: "A", description: "B", view_ids: ["view_today"] }] }));
    expect(own.filter((r) => r.name === "login")).toHaveLength(1);
    expect(own.map((r) => r.viewId)).not.toContain("demo_login");
  });

  it("makes a valid URL scheme", () => {
    expect(schemeOf("habit-tracker")).toBe("habittracker");
    expect(schemeOf("123-app")).toBe("app123app");
  });
});

describe("the files Synkrave writes itself", () => {
  const spec = specWith();
  const scaffold = expoScaffold(spec);

  it("has every project file, with safe paths", () => {
    expect(Object.keys(scaffold).sort()).toEqual([
      ".gitignore",
      ".npmrc",
      "README.md",
      "app.json",
      "app/_layout.tsx",
      "components/Button.tsx",
      "components/Screen.tsx",
      "lib/app-info.ts",
      "lib/theme.ts",
      "lib/types.ts",
      "metro.config.js",
      "package.json",
      "tsconfig.json",
    ]);
    for (const path of Object.keys(scaffold)) expect(isSafePath(path)).toBe(true);
  });

  it("passes the general file checks and every TypeScript file parses", () => {
    const files = asFiles(scaffold);
    expect(errorsOf(validateFileSet(files))).toEqual([]);
    expect(files.flatMap((f) => syntaxErrors(f.path, f.content))).toEqual([]);
  });

  it("uses the versions of the owner's own mobile app and its npm setting", () => {
    const pkg = JSON.parse(packageJson(spec)) as { main: string; dependencies: Record<string, string> };
    expect(pkg.main).toBe("expo-router/entry");
    expect(pkg.dependencies).toMatchObject({ expo: "~57.0.7", "expo-router": "~57.0.7", react: "19.2.3", "react-native": "0.86.3", "@react-native-async-storage/async-storage": "2.2.0" });
    expect(scaffold[".npmrc"]).toBe("legacy-peer-deps=true\n");
  });

  it("writes app.json from the spec, without typed routes", () => {
    const app = (JSON.parse(appJson(spec)) as { expo: Record<string, unknown> }).expo;
    expect(app).toMatchObject({ name: "Habit Tracker", slug: "habit-tracker", scheme: "habittracker", plugins: ["expo-router"] });
    expect(app.experiments).toBe(undefined);
  });

  it("makes a tab for the first five screens and hides the rest", () => {
    const views = Array.from({ length: 8 }, (_, i) => view(i === 0 ? "today" : `v${i}`, `Screen ${i}`));
    const many = specWith({ views, features: [{ id: "feat_a", title: "A", description: "B", view_ids: ["view_today"] }] });
    const layout = layoutFile(many);
    expect(layout.match(/<Tabs\.Screen /g)).toHaveLength(8);
    expect(layout.match(/href: null/g)).toHaveLength(8 - VISIBLE_TABS);
    expect(layout).toContain('name="index"');
    expect(syntaxErrors("app/_layout.tsx", layout)).toEqual([]);
  });

  it("puts the brand colour in the theme, and the data shapes in types", () => {
    expect(scaffold["lib/theme.ts"]).toContain('primary: "#0f766e"');
    expect(scaffold["lib/types.ts"]).toContain("export interface Habit {");
    expect(scaffold["lib/types.ts"]).toContain("  goal: string;");
    const none = expoScaffold(specWith({ data_types: [], features: [{ id: "feat_a", title: "A", description: "B", view_ids: ["view_today"] }] }));
    expect(none["lib/types.ts"]).toBe(undefined);
  });

  it("can never be broken by an app name with quotes, backslashes or line breaks", () => {
    const nasty = specWith({ app_name: 'He said "hi" \\ </script>', summary: 'Line one\nline "two" `three` ${x}' });
    const files = asFiles(expoScaffold(nasty));
    expect(files.flatMap((f) => syntaxErrors(f.path, f.content))).toEqual([]);
    expect(() => JSON.parse(files.find((f) => f.path === "app.json")?.content ?? "")).not.toThrow();
    expect(files.find((f) => f.path === "lib/app-info.ts")?.content).toContain(JSON.stringify('He said "hi" \\ </script>'));
  });
});

describe("the plan", () => {
  const spec = specWith();
  const scaffoldPaths = Object.keys(expoScaffold(spec));

  it("is valid, with data first and the screens two per call", () => {
    const plan = expoPlan(spec);
    expect(checkPlan(plan, scaffoldPaths)).toEqual([]);
    expect(plan.map((g) => g.key)).toEqual(["data", "screens-1", "screens-2"]);
    expect(plan[1]?.paths).toEqual(["app/index.tsx", "app/add.tsx"]);
    expect(plan[2]?.paths).toEqual(["app/progress.tsx"]);
  });

  it("tells the model exactly what to export and which features live where", () => {
    const plan = expoPlan(spec);
    expect(plan[0]?.instructions).toContain("export const habitRows: Habit[] with exactly 3");
    expect(plan[1]?.instructions).toContain("Tap to complete: Tapping a habit marks it done today.");
    expect(plan[1]?.instructions).toContain("habitRows (Habit[])");
    expect(plan[1]?.contextPaths).toEqual(["lib/types.ts", "lib/data.ts"]);
  });

  it("leaves out the data group when there are no data types", () => {
    const none = specWith({ data_types: [], features: [{ id: "feat_a", title: "A", description: "B", view_ids: ["view_today"] }] });
    expect(expoPlan(none).map((g) => g.key)).toEqual(["screens-1", "screens-2"]);
    expect(expoPlan(none)[0]?.contextPaths).toEqual([]);
  });

  it("tells the home screen to link to the screens that have no tab, and marks the demo sign-in", () => {
    const views = Array.from({ length: 7 }, (_, i) => view(i === 0 ? "today" : `v${i}`, `Screen ${i}`));
    const many = specWith({ views, accounts: { needs_login: true }, features: [{ id: "feat_a", title: "A", description: "B", view_ids: ["view_today"] }] });
    const plan = expoPlan(many);
    expect(plan[1]?.instructions).toContain("not in the tab bar");
    expect(plan[1]?.instructions).toContain("Screen 5 (/v5)");
    const login = plan.flatMap((g) => g.instructions.split("\n\n")).find((t) => t.includes("app/login.tsx"));
    expect(login).toContain("Demo only: nothing is sent or stored");
    expect(checkPlan(plan, Object.keys(expoScaffold(many)))).toEqual([]);
  });

  it("stays inside the group limit for the biggest allowed spec", () => {
    const views = Array.from({ length: 12 }, (_, i) => view(i === 0 ? "today" : `s${i}`, `Screen ${i}`));
    const big = specWith({ views, accounts: { needs_login: true }, features: [{ id: "feat_a", title: "A", description: "B", view_ids: ["view_today"] }] });
    const plan = expoPlan(big);
    expect(plan.length).toBeLessThan(13);
    expect(checkPlan(plan, Object.keys(expoScaffold(big)))).toEqual([]);
  });

  it("is what the generator exposes, and it is registered next to the web generator", () => {
    expect(expoGenerator.target).toBe("expo");
    expect(expoGenerator.plan(spec)).toEqual(expoPlan(spec));
    expect(expoGenerator.systemPrompt()).toContain("emit_files");
    clearGenerators();
    registerBuiltinGenerators();
    expect(getGenerator("web")?.target).toBe("web");
    expect(getGenerator("expo")).toBe(expoGenerator);
    expect(getGenerator("agent")?.target).toBe("agent");
    expect(getGenerator("automation")?.target).toBe("automation");
    clearGenerators();
  });
});

describe("expo checks", () => {
  const spec = specWith();
  const codes = (files: Record<string, string>) => validateExpoFiles(asFiles(files), spec).map((p) => `${p.path}:${p.code}:${p.severity}`);
  const SCREEN = 'import { Text } from "react-native";\nimport Screen from "@/components/Screen";\n\nexport default function Index() {\n  return (\n    <Screen>\n      <Text>Hello</Text>\n    </Screen>\n  );\n}\n';

  it("accepts ordinary React Native code", () => {
    expect(codes({ "app/index.tsx": SCREEN })).toEqual([]);
  });

  it("allows the packages the project has, and nothing else", () => {
    const ok = 'import { Link, useRouter } from "expo-router";\nimport AsyncStorage from "@react-native-async-storage/async-storage";\nimport { StatusBar } from "expo-status-bar";\nimport { useSafeAreaInsets } from "react-native-safe-area-context";\nimport { useState } from "react";\nexport default function A() { return null; }\n';
    expect(codes({ "app/a.tsx": ok })).toEqual([]);
    for (const bad of ["react-native-web", "expo-image", "lodash", "@expo/vector-icons", "react-native-reanimated"]) {
      expect(codes({ "app/a.tsx": `import x from "${bad}";\nexport default function A() { return null; }\n` })).toContain("app/a.tsx:unknown_dependency:error");
    }
  });

  it("refuses HTML tags and className, but not generics", () => {
    expect(codes({ "app/a.tsx": "export default function A() { return <div>x</div>; }\n" })).toContain("app/a.tsx:html_tag_in_native:error");
    expect(codes({ "app/a.tsx": 'import { View } from "react-native";\nexport default function A() { return <View className="p-4" />; }\n' })).toContain("app/a.tsx:classname_used:error");
    const generic = 'import { useState } from "react";\nexport default function A() { const [a] = useState<Array<a>>([]); const b: Promise<p> | null = null; return null; }\n';
    expect(codes({ "app/a.tsx": generic })).toEqual([]);
  });

  it("refuses browser APIs, network requests and unsafe code, and only warns about the soft cases", () => {
    const bad = codes({
      "app/a.tsx": 'export default function A() { window.alert("x"); return null; }\n',
      "app/b.tsx": 'export default function B() { localStorage.setItem("a", "b"); return null; }\n',
      "app/c.tsx": 'export default async function C() { await fetch("https://api.example.com"); return null; }\n',
      "app/d.tsx": 'export default function D() { eval("1"); return null; }\n',
    });
    expect(bad).toContain("app/a.tsx:web_api:error");
    expect(bad).toContain("app/b.tsx:web_api:error");
    expect(bad).toContain("app/c.tsx:external_request:error");
    expect(bad).toContain("app/d.tsx:unsafe_code:error");
    const soft = codes({
      "app/e.tsx": 'import { Image } from "react-native";\nexport default function E() { return <Image source={{ uri: "https://x.test/a.png" }} />; }\n',
      "app/f.tsx": "export default function F() { return process.env.SECRET; }\n",
    });
    expect(soft).toContain("app/e.tsx:remote_image:warning");
    expect(soft).toContain("app/f.tsx:env_use:warning");
    expect(soft.filter((c) => c.endsWith(":error"))).toEqual([]);
  });

  it("wants a default export in every screen, and the data exports", () => {
    expect(codes({ "app/a.tsx": "export function A() { return null; }\n" })).toContain("app/a.tsx:missing_default_export:error");
    expect(codes({ "components/Thing.tsx": "export function Thing() { return null; }\n" })).toEqual([]);
    expect(codes({ "lib/data.ts": "export const other = [];\n" })).toContain("lib/data.ts:missing_data_export:error");
    expect(codes({ "lib/data.ts": 'import type { Habit } from "@/lib/types";\nexport const habitRows: Habit[] = [];\n' })).toEqual([]);
  });
});

describe("a realistic generated app passes every check", () => {
  const spec = specWith();
  const model: Record<string, string> = {
    "lib/data.ts":
      'import type { Habit } from "@/lib/types";\n\nexport const habitRows: Habit[] = [\n  { id: "habit-1", name: "Drink water", goal: "Daily" },\n  { id: "habit-2", name: "Read", goal: "Daily" },\n  { id: "habit-3", name: "Run", goal: "Weekly" },\n];\n',
    "app/index.tsx":
      'import { useState } from "react";\nimport { StyleSheet, Text, View } from "react-native";\nimport { Link } from "expo-router";\nimport Button from "@/components/Button";\nimport Screen from "@/components/Screen";\nimport { habitRows } from "@/lib/data";\nimport { colors, spacing } from "@/lib/theme";\n\nexport default function TodayScreen() {\n  const [done, setDone] = useState<string[]>([]);\n  return (\n    <Screen>\n      {habitRows.length === 0 ? <Text style={styles.muted}>No habits yet.</Text> : null}\n      {habitRows.map((habit) => (\n        <View key={habit.id} style={styles.row}>\n          <Text style={styles.name}>{habit.name}</Text>\n          <Button\n            title={done.includes(habit.id) ? "Done" : "Mark done"}\n            variant={done.includes(habit.id) ? "secondary" : "primary"}\n            onPress={() => setDone((d) => [...d, habit.id])}\n          />\n        </View>\n      ))}\n      <Link href="/add" style={styles.link}>Add a habit</Link>\n    </Screen>\n  );\n}\n\nconst styles = StyleSheet.create({\n  row: { gap: spacing.sm },\n  name: { fontSize: 16, color: colors.text },\n  muted: { color: colors.muted },\n  link: { color: colors.primary },\n});\n',
    "app/add.tsx":
      'import { useState } from "react";\nimport { StyleSheet, Text, TextInput } from "react-native";\nimport Button from "@/components/Button";\nimport Screen from "@/components/Screen";\nimport { colors, radius, spacing } from "@/lib/theme";\n\nexport default function AddScreen() {\n  const [name, setName] = useState("");\n  const [saved, setSaved] = useState(false);\n  return (\n    <Screen>\n      <TextInput\n        accessibilityLabel="Habit name"\n        value={name}\n        onChangeText={setName}\n        placeholder="Habit name"\n        style={styles.input}\n      />\n      <Button title="Save habit" disabled={name.trim() === ""} onPress={() => setSaved(true)} />\n      {saved ? <Text accessibilityRole="alert">Saved. It will show up on Today.</Text> : null}\n    </Screen>\n  );\n}\n\nconst styles = StyleSheet.create({\n  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, minHeight: 48 },\n});\n',
    "app/progress.tsx":
      'import { StyleSheet, Text, View } from "react-native";\nimport Screen from "@/components/Screen";\nimport { colors, spacing } from "@/lib/theme";\n\nconst days = [3, 5, 2, 6, 4, 7, 1];\n\nexport default function ProgressScreen() {\n  return (\n    <Screen>\n      <View style={styles.bars}>\n        {days.map((n, i) => (\n          <View key={i} style={[styles.bar, { height: n * 20 }]} />\n        ))}\n      </View>\n      <Text style={styles.caption}>Last seven days</Text>\n    </Screen>\n  );\n}\n\nconst styles = StyleSheet.create({\n  bars: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm, height: 160 },\n  bar: { flex: 1, backgroundColor: colors.primary, borderRadius: 4 },\n  caption: { color: colors.muted },\n});\n',
  };

  it("has no file problems of any kind and every file parses", () => {
    const all = asFiles({ ...expoScaffold(spec), ...model });
    expect(validateFileSet(all)).toEqual([]);
    expect(validateExpoFiles(all, spec)).toEqual([]);
    expect(all.flatMap((f) => syntaxErrors(f.path, f.content))).toEqual([]);
  });

  it("covers exactly the files the plan asks for", () => {
    const planned = expoPlan(spec).flatMap((g) => g.paths).sort();
    expect(Object.keys(model).sort()).toEqual(planned);
  });
});
