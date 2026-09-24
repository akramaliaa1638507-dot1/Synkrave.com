// Builds the Express API into one Vercel serverless function using Vercel's Build Output API.
// Everything (express, drizzle, the @workspace/db TypeScript source) is bundled into a single
// file, so nothing depends on node_modules at runtime and Vercel cannot serve the source as text.
import { build } from "esbuild";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// This file sits in the repo root, next to package.json and src/.
const root = path.dirname(fileURLToPath(import.meta.url));
const outputDir = path.join(root, ".vercel", "output");
const functionDir = path.join(outputDir, "functions", "api", "index.func");

await rm(outputDir, { recursive: true, force: true });
await mkdir(functionDir, { recursive: true });

await build({
  stdin: {
    contents: 'const app = require("./src/app");\nmodule.exports = app.default || app;\n',
    resolveDir: root,
    sourcefile: "vercel-entry.js",
    loader: "js",
  },
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  outfile: path.join(functionDir, "index.js"),
  logLevel: "info",
});

// helpers off: Express parses request bodies itself
await writeFile(
  path.join(functionDir, ".vc-config.json"),
  JSON.stringify(
    { runtime: "nodejs22.x", handler: "index.js", launcherType: "Nodejs", shouldAddHelpers: false },
    null,
    2,
  ),
);

// every request goes to the one function, which keeps the original URL for Express
await writeFile(
  path.join(outputDir, "config.json"),
  JSON.stringify({ version: 3, routes: [{ src: "/(.*)", dest: "/api/index" }] }, null, 2),
);

console.log("Wrote .vercel/output with function /api/index");
