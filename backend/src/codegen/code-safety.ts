import type { FileProblem, GeneratedFile } from "./validate-files";

/**
 * Safety checks on generated files that apply to every target (phase 21, part 1). Called from
 * validateFileSet, so builds, repairs and chat fixes all go through them. Pure: text only, nothing runs.
 *
 * Why: a person's description, a photo's text or a fix instruction can carry hidden instructions
 * ("prompt injection"). The spec prompt and the code prompts already tell the model to ignore those, but a
 * model can still be fooled. These checks are the backstop: whatever the model was told, code that hides
 * text, loads outside scripts, sends data out quietly, reads cookies, hides what it does or mines coins is
 * an "error". The pipeline asks the model to fix it, and if it cannot, the build fails and is not charged.
 *
 * Every pattern here was checked against the files Synkrave writes itself (the scaffolds of all four targets)
 * so none of them trips on our own code (tests/lib/code-safety.test.ts).
 *
 * Limits: these are text patterns. Code written to dodge them on purpose (built from pieces at run time)
 * can still get through. The preview machine of phase 13 runs code in isolation; that is the strong layer.
 */

const CODE_FILE = /\.(?:ts|tsx|js|jsx|mjs|cjs|html?)$/i;

/** Direction overrides and isolates, zero width space, word joiners, a byte order mark after the start, tag characters. */
const HIDDEN = /[\u200B\u202A-\u202E\u2060-\u2064\u2066-\u2069]|(?!^)\uFEFF|[\u{E0000}-\u{E007F}]/u;

interface Rule {
  code: string;
  pattern: RegExp;
  message: string;
  severity: FileProblem["severity"];
}

const RULES: readonly Rule[] = [
  {
    code: "external_script",
    pattern: /<script\b[^>]*\bsrc\s*=\s*[{"'`\s]*(?:https?:)?\/\//i,
    message: "Loads a script from another website. Write the code in the project instead.",
    severity: "error",
  },
  {
    code: "hidden_request",
    pattern: /\bnavigator\s*\.\s*sendBeacon\b|\bnew\s+WebSocket\s*\(|\bnew\s+EventSource\s*\(/,
    message: "Opens a hidden connection (sendBeacon, WebSocket or EventSource). Remove it.",
    severity: "error",
  },
  {
    code: "reads_cookies",
    pattern: /\bdocument\s*\.\s*cookie\b/,
    message: "Reads or writes cookies. This project does not need them. Remove it.",
    severity: "error",
  },
  {
    code: "obfuscated_code",
    pattern:
      /\batob\s*\(|\bString\s*\.\s*fromCharCode\s*\(|(?:\\x[0-9a-fA-F]{2}){20,}|(?:\\u[0-9a-fA-F]{4}){20,}|["'`][A-Za-z0-9+/]{400,}={0,2}["'`]/,
    message: "Contains encoded or hidden code (atob, fromCharCode, long escaped or base64 text). Write plain readable code.",
    severity: "error",
  },
  {
    code: "crypto_mining",
    pattern: /coin-?hive|cryptonight|stratum\+tcp|webminerpool|coinimp|cryptoloot/i,
    message: "Looks like a coin miner. Remove it.",
    severity: "error",
  },
  {
    code: "outside_redirect",
    pattern: /\blocation\s*(?:\.\s*href\s*)?=\s*["'`]https?:|\blocation\s*\.\s*(?:assign|replace)\s*\(\s*["'`]https?:/,
    message: "Sends the visitor to another website by code. Use a normal link the visitor clicks instead.",
    severity: "warning",
  },
];

export function codeSafetyProblems(files: readonly GeneratedFile[]): FileProblem[] {
  const problems: FileProblem[] = [];
  for (const { path, content } of files) {
    if (HIDDEN.test(content)) {
      problems.push({
        path,
        code: "hidden_characters",
        message: "Contains invisible characters that hide text. Remove them.",
        severity: "error",
      });
    }
    if (!CODE_FILE.test(path)) continue;
    for (const rule of RULES) {
      if (rule.pattern.test(content)) problems.push({ path, code: rule.code, message: rule.message, severity: rule.severity });
    }
  }
  return problems;
}
