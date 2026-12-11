/**
 * SPIKE ONLY. Fixed starter files that Synkrave (not the model) would write in the "scaffold" variant.
 * Dependency versions are copied from the owner's own apps (web-frontend/package.json and
 * mobile-app/package.json), so they are versions that already build there. Nothing here was run.
 */
export type FileMap = Record<string, string>;

export function webScaffold(): FileMap {
  return {
    "package.json": JSON.stringify(
      {
        name: "generated-web",
        private: true,
        scripts: { dev: "next dev", build: "next build", start: "next start" },
        dependencies: { next: "^16.4.1", react: "^19.2.0", "react-dom": "^19.2.0" },
        devDependencies: {
          "@tailwindcss/postcss": "^4.1.0",
          "@types/node": "^22.0.0",
          "@types/react": "^19.2.0",
          "@types/react-dom": "^19.2.0",
          postcss: "^8.5.0",
          tailwindcss: "^4.1.0",
          typescript: "~5.9.3",
        },
      },
      null,
      2,
    ),
    "tsconfig.json": JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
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
        include: ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
        exclude: ["node_modules"],
      },
      null,
      2,
    ),
    "postcss.config.mjs": 'export default { plugins: { "@tailwindcss/postcss": {} } };\n',
    "next.config.ts": 'import type { NextConfig } from "next";\nconst config: NextConfig = {};\nexport default config;\n',
    "app/globals.css": '@import "tailwindcss";\n',
    "app/layout.tsx":
      'import "./globals.css";\nimport type { ReactNode } from "react";\n\nexport default function RootLayout({ children }: { children: ReactNode }) {\n  return (\n    <html lang="en">\n      <body>{children}</body>\n    </html>\n  );\n}\n',
  };
}

export function expoScaffold(): FileMap {
  return {
    "package.json": JSON.stringify(
      {
        name: "generated-expo",
        version: "1.0.0",
        main: "expo-router/entry",
        scripts: { start: "expo start", typecheck: "tsc --noEmit" },
        dependencies: {
          expo: "~57.0.7",
          "expo-router": "~57.0.7",
          "expo-status-bar": "~57.0.1",
          "expo-constants": "~57.0.6",
          "expo-linking": "~57.0.3",
          react: "19.2.3",
          "react-dom": "19.2.3",
          "react-native": "0.86.3",
          "react-native-web": "~0.21.0",
          "react-native-screens": "~4.26.0",
          "react-native-safe-area-context": "~5.7.0",
          "@react-native-async-storage/async-storage": "2.2.0",
        },
        devDependencies: { "@types/react": "~19.2.2", typescript: "~6.0.3" },
      },
      null,
      2,
    ),
    "app.json": JSON.stringify({ expo: { name: "generated-expo", slug: "generated-expo", scheme: "generatedexpo", orientation: "portrait" } }, null, 2),
    "tsconfig.json": JSON.stringify({ extends: "expo/tsconfig.base", compilerOptions: { strict: true }, include: ["**/*.ts", "**/*.tsx"] }, null, 2),
  };
}

export function nodeScaffold(name: string): FileMap {
  return {
    "package.json": JSON.stringify(
      {
        name,
        private: true,
        scripts: { typecheck: "tsc --noEmit" },
        dependencies: { "@anthropic-ai/sdk": ">=0.65.0 <1.0.0" },
        devDependencies: { "@types/node": "^22.0.0", typescript: "~5.9.3" },
      },
      null,
      2,
    ),
    "tsconfig.json": JSON.stringify(
      { compilerOptions: { target: "ES2022", module: "commonjs", moduleResolution: "node", strict: true, noEmit: true, esModuleInterop: true, skipLibCheck: true, types: ["node"] }, include: ["**/*.ts"] },
      null,
      2,
    ),
  };
}
