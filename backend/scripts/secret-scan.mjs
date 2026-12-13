// Secret scan (CI extras). Plain Node 22, no packages. Looks through the files of the project for text that
// looks like a real key, token, password in a database address or a private key, so none is pushed to GitHub by
// mistake.
//   node backend/scripts/secret-scan.mjs .        (from the project root)
// Exit code 1 when it finds something. It prints the file, line number and KIND of secret, never the secret.
// Limits: it checks the files as they are now, not the old history (the gitleaks step in ci-extra.yml reads the
// history, advisory). It finds common shapes only; a made-up password in plain words is not found.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";

export const RULES = [
  { name: "Anthropic API key", pattern: /sk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: "OpenAI API key", pattern: /sk-(?!ant-)(?:proj-)?[A-Za-z0-9_-]{40,}/ },
  { name: "Stripe live key", pattern: /\b(?:sk|rk)_live_[0-9a-zA-Z]{20,}/ },
  { name: "AWS access key id", pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "GitHub token", pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})/ },
  { name: "Google API key", pattern: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: "Slack token", pattern: /\bxox[abprs]-[0-9A-Za-z-]{10,}/ },
  { name: "Resend API key", pattern: /\bre_[A-Za-z0-9]{24,}\b/ },
  { name: "Private key block", pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY(?: BLOCK)?-----/ },
  { name: "Database address with a password", pattern: /\bpostgres(?:ql)?:\/\/[^\s:@/'"`]+:([^\s@/'"`]{6,})@(?!localhost|127\.0\.0\.1)[^\s'"`]+/i },
];

/** Words that mark text as an example, not a real secret. A real key never holds a run like "abcdefgh" or "01234567". */
const PLACEHOLDER = /(abcdefgh|01234567|example|placeholder|your[-_ ]?|<[a-z_ -]+>|\$\{|xxxx|\*\*\*\*|not[-_ ]?real|fake|dummy|changeme|redacted|password@|user:pass)/i;

export function scanText(text) {
  const findings = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    if (line.length > 4000) return; // minified or data lines
    for (const rule of RULES) {
      const match = rule.pattern.exec(line);
      if (!match) continue;
      if (PLACEHOLDER.test(match[0]) || (rule.name.startsWith("Database") && PLACEHOLDER.test(match[1] ?? ""))) continue;
      findings.push({ line: index + 1, rule: rule.name });
    }
  });
  return findings;
}

const SKIP_DIRS = new Set([".git", "node_modules", ".next", "dist", "build", "coverage", ".expo", ".turbo"]);
const SKIP_FILES = /(?:package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/;
const BINARY = /\.(?:png|jpe?g|gif|webp|ico|pdf|zip|gz|woff2?|ttf|otf|mp4|mp3|wasm|lockb)$/i;
const MAX_BYTES = 1_000_000;

export function* walk(root) {
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const full = join(root, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) yield* walk(full);
    } else if (entry.isFile() && !SKIP_FILES.test(entry.name) && !BINARY.test(entry.name)) {
      yield full;
    }
  }
}

export function scanTree(root) {
  const results = [];
  let filesChecked = 0;
  for (const file of walk(root)) {
    if (statSync(file).size > MAX_BYTES) continue;
    filesChecked += 1;
    for (const finding of scanText(readFileSync(file, "utf8"))) {
      results.push({ file: relative(root, file).split(sep).join("/"), ...finding });
    }
  }
  return { filesChecked, results };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.argv[2] ?? ".";
  const { filesChecked, results } = scanTree(root);
  console.log(`Secret scan: ${filesChecked} files checked.`);
  for (const r of results) console.log(`FOUND  ${r.file}:${r.line}  ${r.rule}`);
  console.log(results.length === 0 ? "Clean: nothing that looks like a secret." : `\n${results.length} possible secret(s). If one is real: remove it, then change that key at the provider (a key that was pushed once must be treated as leaked).`);
  process.exitCode = results.length === 0 ? 0 : 1;
}
