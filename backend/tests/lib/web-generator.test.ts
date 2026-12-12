import ts from "typescript";
import { describe, expect, it } from "vitest";
import { checkPlan } from "../../src/codegen/generator";
import { webGenerator } from "../../src/codegen/generators/web";
import { camelOf, fieldNames, pascalOf, routesFor, slugOf, packageNameOf } from "../../src/codegen/generators/web-names";
import { webPlan } from "../../src/codegen/generators/web-plan";
import { DEFAULT_PRIMARY_COLOR, typesFile, webScaffold } from "../../src/codegen/generators/web-scaffold";
import { hasUseClient, importsOf, validateWebFiles } from "../../src/codegen/generators/web-validate";
import { validateBuildSpec, type StoredBuildSpec } from "../../src/codegen/spec-schema";
import { errorsOf, isSafePath, validateFileSet, type GeneratedFile } from "../../src/codegen/validate-files";

/**
 * The Next.js generator (phase 11), pure parts: names and routes, the files Synkrave writes itself,
 * the plan, and the web specific checks. Nothing here calls a model or runs npm. What these tests
 * cannot show: that `next build` accepts the result. That is the job of the preview (phase 13).
 */

const view = (n: string, title = `View ${n}`) => ({ id: `view_${n}`, title, purpose: `Purpose of ${n}`, elements: ["Heading", "Text"] });

function specWith(overrides: Record<string, unknown> = {}): StoredBuildSpec {
  const result = validateBuildSpec("website", {
    app_name: "Flour and Salt",
    summary: "A small bakery site with a menu and an order enquiry form.",
    views: [view("home", "Home"), view("menu", "Menu"), view("contact", "Contact")],
    data_types: [
      {
        id: "data_menu_item",
        name: "Menu item",
        fields: [
          { name: "Name", type: "text" },
          { name: "Price (USD)", type: "number" },
          { name: "Vegan", type: "boolean" },
        ],
        sample_rows: 4,
      },
    ],
    features: [
      { id: "feat_enquiry", title: "Order enquiry", description: "A form to ask for an order.", view_ids: ["view_contact"] },
      { id: "feat_menu", title: "Menu list", description: "Shows the items with prices.", view_ids: ["view_menu", "view_home"] },
    ],
    style: { mood: "warm", primary_color: "#c2410c" },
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

describe("names and routes", () => {
  it("makes a stable slug, and avoids reserved ones", () => {
    expect(slugOf("view_menu_page")).toBe("menu-page");
    expect(slugOf("view_api")).toBe("api-page");
    expect(slugOf("view_x")).toBe("x");
  });

  it("makes type and property names that are valid identifiers", () => {
    expect(pascalOf("data_menu_item")).toBe("MenuItem");
    expect(camelOf("data_menu_item")).toBe("menuItem");
    expect(pascalOf("data_2fa_codes")).toBe("T2faCodes");
    expect(fieldNames(["Name", "name", "id", "Price (USD)", "!!!"])).toEqual(["name", "name2", "field3", "priceUsd", "field5"]);
  });

  it("sends the home view to the root and gives every other view its own path", () => {
    const routes = routesFor(specWith());
    expect(routes.map((r) => [r.path, r.file])).toEqual([
      ["/", "app/page.tsx"],
      ["/menu", "app/menu/page.tsx"],
      ["/contact", "app/contact/page.tsx"],
    ]);
  });

  it("uses the first view as the root when none looks like a home page", () => {
    const routes = routesFor(specWith({ views: [view("menu", "Menu"), view("about", "About")], features: [{ id: "feat_a", title: "A", description: "B", view_ids: ["view_menu"] }] }));
    expect(routes.map((r) => r.path)).toEqual(["/", "/about"]);
  });

  it("makes a safe npm name", () => {
    expect(packageNameOf("Flour and Salt")).toBe("flour-and-salt");
    expect(packageNameOf("123 Bakery")).toBe("site-123-bakery");
    expect(packageNameOf("!!!")).toBe("site");
  });
});

describe("the files Synkrave writes itself", () => {
  const spec = specWith();
  const scaffold = webScaffold(spec);

  it("has every project file, with safe paths", () => {
    expect(Object.keys(scaffold).sort()).toEqual([
      ".gitignore",
      "README.md",
      "app/globals.css",
      "app/layout.tsx",
      "lib/site.ts",
      "lib/types.ts",
      "next.config.ts",
      "package.json",
      "postcss.config.mjs",
      "tsconfig.json",
    ]);
    for (const path of Object.keys(scaffold)) expect(isSafePath(path)).toBe(true);
  });

  it("passes the general file checks and every TypeScript file parses", () => {
    const files = asFiles(scaffold);
    expect(errorsOf(validateFileSet(files))).toEqual([]);
    expect(files.flatMap((f) => syntaxErrors(f.path, f.content))).toEqual([]);
  });

  it("writes package.json with the versions of the owner's own web app", () => {
    const pkg = JSON.parse(scaffold["package.json"] as string) as { name: string; dependencies: Record<string, string> };
    expect(pkg.name).toBe("flour-and-salt");
    expect(pkg.dependencies).toEqual({ next: "^16.4.1", react: "^19.2.0", "react-dom": "^19.2.0" });
  });

  it("puts the brand colour in the theme, with a default", () => {
    expect(scaffold["app/globals.css"]).toContain("--color-primary: #c2410c;");
    const plain = webScaffold(specWith({ style: { mood: "calm" } }));
    expect(plain["app/globals.css"]).toContain(`--color-primary: ${DEFAULT_PRIMARY_COLOR};`);
  });

  it("writes the data shapes from the spec", () => {
    const text = typesFile(spec);
    expect(text).toContain("export interface MenuItem {");
    expect(text).toContain("  id: string;");
    expect(text).toContain("  name: string;");
    expect(text).toContain("  priceUsd: number;");
    expect(text).toContain("  vegan: boolean;");
    expect(webScaffold(specWith({ data_types: [], features: [{ id: "feat_a", title: "A", description: "B", view_ids: ["view_home"] }] }))["lib/types.ts"]).toBe(undefined);
  });

  it("can never be broken by an app name with quotes, backslashes or line breaks", () => {
    const nasty = specWith({ app_name: 'He said "hi" \\ </script>', summary: 'Line one\nline "two" `three` ${x}' });
    const files = asFiles(webScaffold(nasty));
    expect(files.flatMap((f) => syntaxErrors(f.path, f.content))).toEqual([]);
    const site = files.find((f) => f.path === "lib/site.ts")?.content ?? "";
    expect(site).toContain(JSON.stringify('He said "hi" \\ </script>'));
    expect(files.find((f) => f.path === "README.md")?.content).not.toContain("`three`");
  });

  it("lists the navigation, with a demo sign-in page only when accounts are asked for", () => {
    const site = webScaffold(spec)["lib/site.ts"] as string;
    expect(site).toContain('"href": "/menu"');
    expect(site).not.toContain("/login");
    const withLogin = webScaffold(specWith({ accounts: { needs_login: true } }))["lib/site.ts"] as string;
    expect(withLogin).toContain('"href": "/login"');
  });
});

describe("the plan", () => {
  const spec = specWith();
  const scaffoldPaths = Object.keys(webScaffold(spec));

  it("is valid and has shared, data and page groups in order", () => {
    const plan = webPlan(spec);
    expect(checkPlan(plan, scaffoldPaths)).toEqual([]);
    expect(plan.map((g) => g.key)).toEqual(["shared", "data", "pages-1", "pages-2"]);
    expect(plan[0]?.paths).toEqual(["components/SiteHeader.tsx", "components/SiteFooter.tsx"]);
    expect(plan[1]?.paths).toEqual(["lib/data.ts"]);
    expect(plan[2]?.paths).toEqual(["app/page.tsx", "app/menu/page.tsx"]);
    expect(plan[3]?.paths).toEqual(["app/contact/page.tsx"]);
  });

  it("tells the model exactly which names to export and which features live where", () => {
    const plan = webPlan(spec);
    expect(plan[1]?.instructions).toContain("export const menuItemRows: MenuItem[] with exactly 4");
    expect(plan[1]?.instructions).toContain("priceUsd (number");
    expect(plan[3]?.instructions).toContain("Order enquiry: A form to ask for an order.");
    expect(plan[2]?.instructions).toContain("menuItemRows (MenuItem[])");
    expect(plan[2]?.contextPaths).toEqual(["lib/site.ts", "lib/types.ts", "lib/data.ts"]);
  });

  it("leaves out the data group when there are no data types", () => {
    const noData = specWith({ data_types: [], features: [{ id: "feat_a", title: "A", description: "B", view_ids: ["view_home"] }] });
    expect(webPlan(noData).map((g) => g.key)).toEqual(["shared", "pages-1", "pages-2"]);
    expect(webPlan(noData)[1]?.contextPaths).toEqual(["lib/site.ts"]);
  });

  it("adds a labelled demo sign-in page when accounts are asked for and no view is one", () => {
    const login = specWith({ accounts: { needs_login: true } });
    const plan = webPlan(login);
    expect(plan[0]?.paths).toContain("app/login/page.tsx");
    expect(plan[0]?.instructions).toContain("Demo only");
    expect(checkPlan(plan, Object.keys(webScaffold(login)))).toEqual([]);

    const ownLogin = specWith({ accounts: { needs_login: true }, views: [view("home", "Home"), view("login", "Sign in")], features: [{ id: "feat_a", title: "A", description: "B", view_ids: ["view_home"] }] });
    expect(webPlan(ownLogin)[0]?.paths).not.toContain("app/login/page.tsx");
  });

  it("stays inside the group limit for the biggest allowed spec", () => {
    const views = Array.from({ length: 12 }, (_, i) => view(i === 0 ? "home" : `page${i}`, `Page ${i}`));
    const big = specWith({ views, features: [{ id: "feat_a", title: "A", description: "B", view_ids: ["view_home"] }], accounts: { needs_login: true } });
    const plan = webPlan(big);
    expect(plan.length).toBeLessThan(13);
    expect(checkPlan(plan, Object.keys(webScaffold(big)))).toEqual([]);
  });

  it("is what the generator exposes", () => {
    expect(webGenerator.target).toBe("web");
    expect(webGenerator.plan(spec)).toEqual(webPlan(spec));
    expect(webGenerator.systemPrompt()).toContain("emit_files");
  });
});

describe("web checks", () => {
  const spec = specWith();
  const codes = (files: Record<string, string>) => validateWebFiles(asFiles(files), spec).map((p) => `${p.path}:${p.code}:${p.severity}`);

  const PAGE = 'import Link from "next/link";\nimport type { ReactNode } from "react";\nimport { navItems } from "@/lib/site";\n\nexport default function Page(): ReactNode {\n  return <Link href="/">{navItems.length}</Link>;\n}\n';

  it("accepts ordinary Next.js code, including multi-line imports", () => {
    const multi = 'import {\n  navItems,\n  siteName,\n} from "@/lib/site";\nexport default function Page() { return <p>{siteName}{navItems.length}</p>; }\n';
    expect(codes({ "app/page.tsx": PAGE, "app/menu/page.tsx": multi })).toEqual([]);
  });

  it("refuses packages the project does not have", () => {
    expect(codes({ "app/page.tsx": 'import axios from "axios";\nexport default function P() { return null; }\n' })).toContain("app/page.tsx:unknown_dependency:error");
    expect(codes({ "app/page.tsx": 'import "lodash";\nexport default function P() { return null; }\n' })).toContain("app/page.tsx:unknown_dependency:error");
    expect(codes({ "app/page.tsx": 'const x = await import("framer-motion");\nexport default function P() { return null; }\n' })).toContain("app/page.tsx:unknown_dependency:error");
    expect(codes({ "app/page.tsx": 'export { a } from "left-pad";\nexport default function P() { return null; }\n' })).toContain("app/page.tsx:unknown_dependency:error");
  });

  it("finds the imports of a file", () => {
    expect(importsOf('import a from "./a";\nimport type { B } from "@/b";\nimport "./c.css";\nconst d = require("fs");')).toEqual(["./a", "@/b", "./c.css", "fs"]);
  });

  it('needs "use client" for state, effects and handlers, and only then', () => {
    const state = 'import { useState } from "react";\nexport default function P() { const [a] = useState(0); return <p>{a}</p>; }\n';
    expect(codes({ "app/page.tsx": state })).toContain("app/page.tsx:needs_use_client:error");
    expect(codes({ "app/page.tsx": '"use client";\n' + state })).toEqual([]);
    expect(codes({ "app/page.tsx": 'export default function P() { return <button onClick={() => {}}>x</button>; }\n' })).toContain("app/page.tsx:needs_use_client:error");
    expect(codes({ "app/page.tsx": "export default function P() { return <p>static</p>; }\n" })).toEqual([]);
  });

  it('recognises "use client" after comments and with single quotes', () => {
    expect(hasUseClient("// note\n/* more */\n'use client';\nconst a = 1;")).toBe(true);
    expect(hasUseClient("const a = 1;\n'use client';")).toBe(false);
  });

  it("refuses metadata in a client file and a page without a default export", () => {
    expect(codes({ "app/page.tsx": '"use client";\nexport const metadata = {};\nexport default function P() { return null; }\n' })).toContain("app/page.tsx:client_metadata:error");
    expect(codes({ "app/menu/page.tsx": "export function Page() { return null; }\n" })).toContain("app/menu/page.tsx:missing_default_export:error");
    expect(codes({ "components/SiteHeader.tsx": "export function SiteHeader() { return null; }\n" })).toContain("components/SiteHeader.tsx:missing_default_export:error");
    expect(codes({ "lib/helpers.ts": "export const a = 1;\n" })).toEqual([]);
  });

  it("refuses network requests and unsafe code, and only warns about the soft cases", () => {
    const bad = codes({
      "app/a/page.tsx": 'export default async function P() { const r = await fetch("https://api.example.com/x"); return <p>{String(r.ok)}</p>; }\n',
      "app/b/page.tsx": 'export default function P() { eval("1"); return null; }\n',
    });
    expect(bad).toContain("app/a/page.tsx:external_request:error");
    expect(bad).toContain("app/b/page.tsx:unsafe_code:error");
    const soft = codes({
      "app/c/page.tsx": 'export default function P() { return <img src="https://x.test/a.png" alt="" />; }\n',
      "app/d/page.tsx": 'export default function P() { return <div dangerouslySetInnerHTML={{ __html: "a" }} />; }\n',
      "app/e/page.tsx": "export default function P() { return <p>{process.env.SECRET}</p>; }\n",
    });
    expect(soft).toContain("app/c/page.tsx:remote_image:warning");
    expect(soft).toContain("app/d/page.tsx:unsafe_html:warning");
    expect(soft).toContain("app/e/page.tsx:env_use:warning");
    expect(soft.filter((c) => c.endsWith(":error"))).toEqual([]);
  });

  it("wants lib/data.ts to export every array the pages were told about", () => {
    expect(codes({ "lib/data.ts": "export const other = [];\n" })).toContain("lib/data.ts:missing_data_export:error");
    expect(codes({ "lib/data.ts": 'import type { MenuItem } from "@/lib/types";\nexport const menuItemRows: MenuItem[] = [];\n' })).toEqual([]);
  });
});

describe("a realistic generated site passes every check", () => {
  const spec = specWith();
  const model: Record<string, string> = {
    "components/SiteHeader.tsx":
      'import Link from "next/link";\nimport { navItems, siteName } from "@/lib/site";\n\nexport default function SiteHeader() {\n  return (\n    <header className="border-b border-slate-200">\n      <nav className="mx-auto flex max-w-5xl flex-wrap items-center gap-4 p-4" aria-label="Main">\n        <Link href="/" className="font-semibold text-primary">{siteName}</Link>\n        {navItems.map((item) => (\n          <Link key={item.href} href={item.href} className="text-slate-700 hover:text-primary">{item.label}</Link>\n        ))}\n      </nav>\n    </header>\n  );\n}\n',
    "components/SiteFooter.tsx":
      'import { siteName, siteSummary } from "@/lib/site";\n\nexport default function SiteFooter() {\n  return (\n    <footer className="border-t border-slate-200 p-4 text-sm text-slate-600">\n      <p>{siteName}: {siteSummary}</p>\n      <p>{new Date().getFullYear()}</p>\n    </footer>\n  );\n}\n',
    "lib/data.ts":
      'import type { MenuItem } from "@/lib/types";\n\nexport const menuItemRows: MenuItem[] = [\n  { id: "menu-item-1", name: "Sourdough loaf", priceUsd: 6, vegan: true },\n  { id: "menu-item-2", name: "Butter croissant", priceUsd: 3.5, vegan: false },\n];\n',
    "app/page.tsx":
      'import Link from "next/link";\nimport { menuItemRows } from "@/lib/data";\n\nexport default function HomePage() {\n  return (\n    <main className="mx-auto max-w-5xl p-6">\n      <h1 className="text-3xl font-bold">Fresh bread, every morning</h1>\n      <ul>{menuItemRows.map((m) => <li key={m.id}>{m.name}</li>)}</ul>\n      <Link href="/menu" className="text-primary">See the menu</Link>\n    </main>\n  );\n}\n',
    "app/menu/page.tsx":
      'import { menuItemRows } from "@/lib/data";\n\nexport default function MenuPage() {\n  return (\n    <main className="mx-auto max-w-5xl p-6">\n      <h1 className="text-2xl font-bold">Menu</h1>\n      <ul>{menuItemRows.map((m) => <li key={m.id}>{m.name}: ${m.priceUsd}</li>)}</ul>\n    </main>\n  );\n}\n',
    "app/contact/page.tsx":
      '"use client";\n\nimport { useState } from "react";\n\nexport default function ContactPage() {\n  const [sent, setSent] = useState(false);\n  return (\n    <main className="mx-auto max-w-xl p-6">\n      <h1 className="text-2xl font-bold">Contact</h1>\n      <form onSubmit={(e) => { e.preventDefault(); setSent(true); }}>\n        <label htmlFor="name">Name</label>\n        <input id="name" name="name" required className="border p-2" />\n        <button type="submit" className="bg-primary px-4 py-2 text-white">Send</button>\n      </form>\n      {sent ? <p role="status">Thanks, we will get back to you.</p> : null}\n    </main>\n  );\n}\n',
  };

  it("has no file problems of any kind and every file parses", () => {
    const all = asFiles({ ...webScaffold(spec), ...model });
    expect(validateFileSet(all)).toEqual([]);
    expect(validateWebFiles(all, spec)).toEqual([]);
    expect(all.flatMap((f) => syntaxErrors(f.path, f.content))).toEqual([]);
  });

  it("covers exactly the files the plan asks for", () => {
    const planned = webPlan(spec).flatMap((g) => g.paths).sort();
    expect(Object.keys(model).sort()).toEqual(planned);
  });
});
