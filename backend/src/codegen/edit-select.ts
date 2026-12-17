import type { FileMap } from "./generator";
import { MAX_CONTEXT_CHARS, MAX_CONTEXT_FILES } from "./edit-limits";

/**
 * Picks the files the model sees in full for a chat fix (phase 17). The model always sees the full list
 * of paths, but file contents cost input tokens, so only a few files are sent. The choice is a plain
 * word match, no AI call: a path named in the request, then words of the request found in a path or in
 * the file. It is a guess at what the model needs, not a measured rule. The person can also name files.
 */

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "that",
  "this",
  "with",
  "from",
  "have",
  "has",
  "are",
  "was",
  "can",
  "you",
  "make",
  "change",
  "add",
  "remove",
  "please",
  "should",
  "would",
  "could",
  "into",
  "when",
  "then",
  "also",
  "more",
  "less",
  "like",
  "want",
  "need",
  "text",
  "page",
  "app",
  "use",
  "its",
  "not",
]);

function wordsOf(text: string): string[] {
  return [
    ...new Set(
      text
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3 && !STOP_WORDS.has(w)),
    ),
  ];
}

function countUpTo(text: string, word: string, max: number): number {
  let count = 0;
  let from = 0;
  while (count < max) {
    const at = text.indexOf(word, from);
    if (at === -1) break;
    count += 1;
    from = at + word.length;
  }
  return count;
}

const FALLBACK = /(?:^|\/)(?:page|layout|index|steps|tools|knowledge|agent-config|automation-config|app)\.(?:ts|tsx|js|json)$/;

export function selectFiles(files: FileMap, instruction: string, named: readonly string[] = []): string[] {
  const lowerInstruction = instruction.toLowerCase();
  const words = wordsOf(instruction);
  const mentionsPackage = /\b(?:package|dependenc|install|library|npm)/.test(lowerInstruction);

  const scored = Object.entries(files)
    .filter(([path]) => path !== "package-lock.json" && (path !== "package.json" || mentionsPackage || named.includes(path)))
    .map(([path, content]) => {
      const lowerPath = path.toLowerCase();
      const base = lowerPath.split("/").pop() ?? lowerPath;
      let score = 0;
      if (named.includes(path)) score += 1000;
      if (lowerInstruction.includes(lowerPath)) score += 100;
      else if (base.length >= 5 && lowerInstruction.includes(base)) score += 60;
      const lowerContent = content.toLowerCase();
      for (const word of words) {
        if (lowerPath.includes(word)) score += 5;
        score += countUpTo(lowerContent, word, 3);
      }
      return { path, score, size: content.length };
    });

  let ranked = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
  if (ranked.length === 0) {
    ranked = scored.filter((s) => FALLBACK.test(s.path)).sort((a, b) => a.size - b.size || a.path.localeCompare(b.path));
  }

  const chosen: string[] = [];
  let total = 0;
  for (const item of ranked) {
    if (chosen.length >= MAX_CONTEXT_FILES) break;
    // A named file and the best match always go in; others only while there is room.
    if (chosen.length > 0 && !named.includes(item.path) && total + item.size > MAX_CONTEXT_CHARS) continue;
    chosen.push(item.path);
    total += item.size;
  }
  return chosen;
}
