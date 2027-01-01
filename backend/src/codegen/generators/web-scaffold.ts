import type { FileMap } from "../generator";
import type { StoredBuildSpec } from "../spec-schema";
import { ACCOUNT_ROUTE, accountFiles, accountReadme } from "./web-accounts";
import { fieldNames, packageNameOf, pascalOf, plainLine, routesFor } from "./web-names";

/**
 * The files Synkrave writes itself for a generated Next.js site (phase 11). The model never writes
 * these, so the parts that must be exactly right (versions, config, navigation, types) cost no
 * model tokens and cannot be got wrong.
 *
 * Dependency versions are copied from the owner's own web app (web-frontend/package.json), so they
 * are versions known to build together. Every value that comes from the spec is put into code with
 * JSON.stringify, so a quote, a backslash or a line break in an app name can never break a file.
 * Nothing here was run through npm (this environment cannot): the real build check is the preview.
 */

export const DEFAULT_PRIMARY_COLOR = "#2563eb";

const TS_TYPE: Record<string, string> = {
  text: "string",
  long_text: "string",
  choice: "string",
  date: "string",
  image: "string",
  number: "number",
  boolean: "boolean",
};

function primaryColorOf(spec: StoredBuildSpec): string {
  return spec.style.primary_color ?? DEFAULT_PRIMARY_COLOR;
}

/** lib/types.ts: one interface per data type. Written by Synkrave so every page agrees on the shapes. */
export function typesFile(spec: StoredBuildSpec): string {
  const blocks = spec.data_types.map((dataType) => {
    const names = fieldNames(dataType.fields.map((f) => f.name));
    const lines = dataType.fields.map((field, i) => `  ${names[i]}: ${TS_TYPE[field.type] ?? "string"};`);
    return `export interface ${pascalOf(dataType.id)} {\n  id: string;\n${lines.join("\n")}\n}`;
  });
  return `// Sample data shapes. This site has no backend: the data lives in lib/data.ts.\n\n${blocks.join("\n\n")}\n`;
}

export function siteFile(spec: StoredBuildSpec): string {
  const routes = routesFor(spec);
  const nav = [...routes, ...(spec.accounts.needs_login ? [{ title: "My account", path: ACCOUNT_ROUTE }] : [])].map((r) => ({
    label: r.title,
    href: r.path,
  }));
  return [
    "export const siteName = " + JSON.stringify(spec.app_name) + ";",
    "export const siteSummary = " + JSON.stringify(spec.summary) + ";",
    "",
    "export const navItems: ReadonlyArray<{ label: string; href: string }> = " + JSON.stringify(nav, null, 2) + ";",
    "",
  ].join("\n");
}

export function layoutFile(_spec: StoredBuildSpec): string {
  return `import "./globals.css";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import SiteFooter from "@/components/SiteFooter";
import SiteHeader from "@/components/SiteHeader";
import { siteName, siteSummary } from "@/lib/site";

export const metadata: Metadata = {
  title: siteName,
  description: siteSummary,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col bg-white text-slate-900 antialiased">
        <SiteHeader />
        <div className="flex-1">{children}</div>
        <SiteFooter />
      </body>
    </html>
  );
}
`;
}

export function packageJson(spec: StoredBuildSpec): string {
  const accounts = spec.accounts.needs_login;
  return JSON.stringify(
    {
      name: packageNameOf(spec.app_name),
      version: "0.1.0",
      private: true,
      scripts: { dev: "next dev", build: "next build", start: "next start" },
      dependencies: {
        next: "^16.4.1",
        react: "^19.2.0",
        "react-dom": "^19.2.0",
        ...(accounts ? { "better-auth": "^1.7.16", pg: "^8.16.0" } : {}),
      },
      devDependencies: {
        "@tailwindcss/postcss": "^4.1.0",
        "@types/node": "^22.0.0",
        ...(accounts ? { "@types/pg": "^8.15.0" } : {}),
        "@types/react": "^19.2.0",
        "@types/react-dom": "^19.2.0",
        postcss: "^8.5.0",
        tailwindcss: "^4.1.0",
        typescript: "~5.9.3",
      },
    },
    null,
    2,
  );
}

const TSCONFIG = JSON.stringify(
  {
    compilerOptions: {
      target: "ES2017",
      lib: ["dom", "dom.iterable", "esnext"],
      allowJs: false,
      skipLibCheck: true,
      strict: true,
      noEmit: true,
      esModuleInterop: true,
      module: "esnext",
      moduleResolution: "bundler",
      resolveJsonModule: true,
      isolatedModules: true,
      jsx: "react-jsx",
      incremental: true,
      plugins: [{ name: "next" }],
      paths: { "@/*": ["./*"] },
    },
    include: ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts", ".next/dev/types/**/*.ts"],
    exclude: ["node_modules"],
  },
  null,
  2,
);

export function readme(spec: StoredBuildSpec): string {
  return `# ${plainLine(spec.app_name)}

${plainLine(spec.summary)}

Made with Synkrave. This is a front-end only site with sample data: there is no database and no sign-in server.
All sample data is in \`lib/data.ts\`.

## Run it

\`\`\`
npm install
npm run dev
\`\`\`

Then open http://localhost:3000. To make a production build run \`npm run build\`.
`;
}

/** Every file Synkrave writes itself for a Next.js site made from this spec. */
export function webScaffold(spec: StoredBuildSpec): FileMap {
  const files: FileMap = {
    "package.json": packageJson(spec) + "\n",
    "tsconfig.json": TSCONFIG + "\n",
    "postcss.config.mjs": 'export default { plugins: { "@tailwindcss/postcss": {} } };\n',
    "next.config.ts": 'import type { NextConfig } from "next";\n\nconst config: NextConfig = {};\n\nexport default config;\n',
    ".gitignore": "node_modules\n.next\nout\nnext-env.d.ts\n.env\n.env.local\n*.tsbuildinfo\n",
    "README.md": readme(spec),
    "app/globals.css": `@import "tailwindcss";\n\n@theme {\n  --color-primary: ${primaryColorOf(spec)};\n}\n`,
    "app/layout.tsx": layoutFile(spec),
    "lib/site.ts": siteFile(spec),
  };
  if (spec.data_types.length > 0) {
    files["lib/types.ts"] = typesFile(spec);
  }
  if (spec.accounts.needs_login) {
    Object.assign(files, accountFiles(spec), { "README.md": accountReadme(spec.app_name) });
  }
  return files;
}
