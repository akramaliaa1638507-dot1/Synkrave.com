import { codeSafetyProblems } from "./code-safety";
import { FILE_LIMITS } from "./limits";

/**
 * Checks on a set of generated files (phase 10). Pure: no database, no network, nothing is run.
 *
 * What this CAN catch: unsafe paths, secrets, empty files, files cut off or left as placeholders,
 * broken package.json, too many or too large files. What it CANNOT catch: whether the code
 * compiles or runs. A real build needs a machine that can run npm (the functions here cannot),
 * so that check belongs to the preview step of phases 11 and 12.
 *
 * "error" problems make the pipeline ask the model to repair the files (a bounded number of times).
 * "warning" problems are recorded but never trigger a paid repair.
 */

export interface GeneratedFile {
  path: string;
  content: string;
}

export interface FileProblem {
  path: string;
  code: string;
  message: string;
  severity: "error" | "warning";
}

const SEGMENT = "[A-Za-z0-9._@()\\[\\]+\\-]+";
const SAFE_PATH = new RegExp(`^${SEGMENT}(?:/${SEGMENT})*$`);
const BLOCKED_SEGMENTS = new Set([".git", "node_modules", ".next", ".expo", ".vercel"]);

/** Relative, forward slashes, no "..", no secrets files, no tooling folders. */
export function isSafePath(path: string): boolean {
  if (path.length === 0 || path.length > FILE_LIMITS.maxPathChars) return false;
  if (!SAFE_PATH.test(path)) return false;
  const parts = path.split("/");
  for (const part of parts) {
    if (part === "." || part === ".." || BLOCKED_SEGMENTS.has(part)) return false;
    if (part.startsWith(".env") && part !== ".env.example") return false;
  }
  return true;
}

const SECRET_PATTERNS: ReadonlyArray<{ name: string; pattern: RegExp }> = [
  { name: "an Anthropic key", pattern: /sk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: "an AWS access key", pattern: /AKIA[0-9A-Z]{16}/ },
  { name: "a private key", pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/ },
  { name: "a GitHub token", pattern: /gh[pousr]_[A-Za-z0-9]{36,}/ },
  { name: "a Slack token", pattern: /xox[baprs]-[A-Za-z0-9-]{10,}/ },
];

const PLACEHOLDER_PATTERNS: readonly RegExp[] = [
  /\/\/\s*\.\.\.\s*(?:rest|remaining|more|other)/i,
  /rest of (?:the )?(?:code|file|component|page)/i,
  /(?:code|implementation) (?:goes|omitted) here/i,
  /\/\*\s*\.\.\.\s*\*\//,
];

const CODE_EXTENSIONS = /\.(?:ts|tsx|js|jsx|mjs|cjs)$/;

/** Counts unclosed brackets, skipping strings and comments. A heuristic: it only ever yields a warning. */
export function bracketBalance(source: string): number {
  let depth = 0;
  let i = 0;
  const n = source.length;
  while (i < n) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === "/" && next === "/") {
      while (i < n && source[i] !== "\n") i += 1;
    } else if (ch === "/" && next === "*") {
      i += 2;
      while (i < n && !(source[i] === "*" && source[i + 1] === "/")) i += 1;
      i += 2;
    } else if (ch === "'" || ch === '"') {
      // A normal string ends at its quote or at the end of the line (an apostrophe in text must not run on).
      i += 1;
      while (i < n && source[i] !== ch && source[i] !== "\n") {
        if (source[i] === "\\") i += 1;
        i += 1;
      }
    } else if (ch === "`") {
      i += 1;
      while (i < n && source[i] !== "`") {
        if (source[i] === "\\") i += 1;
        i += 1;
      }
    } else if (ch === "{" || ch === "(" || ch === "[") {
      depth += 1;
    } else if (ch === "}" || ch === ")" || ch === "]") {
      depth -= 1;
    }
    i += 1;
  }
  return depth;
}

const STRICT_JSON = new Set(["package.json", "app.json"]);

export function validateFileSet(files: readonly GeneratedFile[]): FileProblem[] {
  const problems: FileProblem[] = [];
  if (files.length > FILE_LIMITS.maxFiles) {
    problems.push({ path: "", code: "too_many_files", message: `More than ${FILE_LIMITS.maxFiles} files.`, severity: "error" });
  }
  let total = 0;
  const seen = new Set<string>();
  for (const file of files) {
    total += file.content.length;
    const lower = file.path.toLowerCase();
    if (seen.has(lower)) {
      problems.push({ path: file.path, code: "duplicate_path", message: "Two files share this path.", severity: "error" });
    }
    seen.add(lower);

    if (!isSafePath(file.path)) {
      problems.push({ path: file.path, code: "unsafe_path", message: "This path is not allowed.", severity: "error" });
      continue;
    }
    if (file.content.length > FILE_LIMITS.maxFileChars) {
      problems.push({
        path: file.path,
        code: "file_too_large",
        message: `Longer than ${FILE_LIMITS.maxFileChars} characters.`,
        severity: "error",
      });
    }
    if (file.content.trim() === "" && !file.path.endsWith(".gitkeep")) {
      problems.push({ path: file.path, code: "empty_file", message: "The file is empty.", severity: "error" });
      continue;
    }
    for (const { name, pattern } of SECRET_PATTERNS) {
      if (pattern.test(file.content)) {
        problems.push({
          path: file.path,
          code: "secret_in_code",
          message: `Looks like ${name}. Read secrets from environment variables instead.`,
          severity: "error",
        });
      }
    }
    if (CODE_EXTENSIONS.test(file.path) || file.path.endsWith(".md")) {
      if (PLACEHOLDER_PATTERNS.some((p) => p.test(file.content))) {
        problems.push({
          path: file.path,
          code: "placeholder_code",
          message: "Contains a placeholder instead of real code. Write the whole file.",
          severity: "error",
        });
      }
    }
    if (file.path.endsWith(".json")) {
      try {
        JSON.parse(file.content);
      } catch {
        const strict = STRICT_JSON.has(file.path.split("/").pop() ?? "");
        problems.push({ path: file.path, code: "invalid_json", message: "Not valid JSON.", severity: strict ? "error" : "warning" });
      }
    }
    if (CODE_EXTENSIONS.test(file.path) && bracketBalance(file.content) !== 0) {
      problems.push({
        path: file.path,
        code: "unbalanced_brackets",
        message: "Brackets do not balance. The file may be cut off.",
        severity: "warning",
      });
    }
  }
  if (total > FILE_LIMITS.maxTotalChars) {
    problems.push({
      path: "",
      code: "total_too_large",
      message: `All files together are longer than ${FILE_LIMITS.maxTotalChars} characters.`,
      severity: "error",
    });
  }
  // Phase 21: hidden characters, outside scripts, quiet requests, cookies, encoded code, miners.
  problems.push(...codeSafetyProblems(files));
  return problems;
}

export function errorsOf(problems: readonly FileProblem[]): FileProblem[] {
  return problems.filter((p) => p.severity === "error");
}

/** A short text for the model: what is wrong, file by file. */
export function describeProblems(problems: readonly FileProblem[]): string {
  return problems.map((p) => `- ${p.path === "" ? "(project)" : p.path}: ${p.message}`).join("\n");
}
