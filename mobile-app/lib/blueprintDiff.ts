/**
 * Same file as web-frontend/lib/blueprint-diff.ts. Keep the two in step.
 *
 * A plain list of what changed between two versions of a blueprint, worked out in the browser
 * from the blueprint before and after a chat edit. Lists are compared by item id:
 *   +  added     -  removed     ~  changed
 * Loose data in, so every read is defensive and nothing here throws.
 */
export interface DiffLine {
  sign: "+" | "-" | "~";
  text: string;
}

const MAX_LINES = 30;

type Rec = Record<string, unknown>;

function isRecord(value: unknown): value is Rec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function pretty(value: string): string {
  return value.replaceAll("_", " ");
}

function labelOf(item: Rec): string {
  const label = text(item["name"]) || text(item["title"]) || text(item["heading"]) || text(item["rule"]) || text(item["app"]) || text(item["id"]) || "item";
  return label.length > 60 ? `${label.slice(0, 57)}...` : label;
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function idMap(items: unknown[]): Map<string, Rec> | null {
  const map = new Map<string, Rec>();
  for (const item of items) {
    if (!isRecord(item)) return null;
    const id = text(item["id"]);
    if (id === "") return null;
    map.set(id, item);
  }
  return map;
}

export function diffBlueprints(before: unknown, after: unknown): DiffLine[] {
  if (!isRecord(before) || !isRecord(after)) return [];
  const lines: DiffLine[] = [];
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);

  for (const key of keys) {
    const was = before[key];
    const now = after[key];
    if (same(was, now)) continue;
    const name = pretty(key);

    if (Array.isArray(was) && Array.isArray(now)) {
      const oldMap = idMap(was);
      const newMap = idMap(now);
      if (oldMap !== null && newMap !== null) {
        for (const [id, item] of newMap) {
          const old = oldMap.get(id);
          if (old === undefined) lines.push({ sign: "+", text: `${name}: ${labelOf(item)}` });
          else if (!same(old, item)) lines.push({ sign: "~", text: `${name}: ${labelOf(item)}` });
        }
        for (const [id, item] of oldMap) {
          if (!newMap.has(id)) lines.push({ sign: "-", text: `${name}: ${labelOf(item)}` });
        }
        continue;
      }
    }
    lines.push({ sign: "~", text: name });
  }

  if (lines.length <= MAX_LINES) return lines;
  const extra = lines.length - MAX_LINES;
  return [...lines.slice(0, MAX_LINES), { sign: "~", text: `${extra} more changes` }];
}
