/**
 * Small Markdown helpers for the export docs (export-docs-*.ts).
 *
 * Blueprint text comes from an AI model and from the person's own edits, so it is never
 * pasted into Markdown raw. Every helper here collapses control characters and escapes
 * "<" and ">" (so nothing can turn into HTML on GitHub or Bitbucket). Table cells also
 * escape "|" so one value cannot break a row.
 */

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

/** One line of plain text: no control characters, collapsed whitespace, capped length. */
export function plain(value: unknown, max: number = 500): string {
  if (typeof value !== "string") return "";
  return value.replace(CONTROL_CHARS, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

/** Plain text that is safe to put in a Markdown paragraph, heading or list item. */
export function line(value: unknown, max: number = 500): string {
  return plain(value, max).replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Text that is safe inside a table cell. Empty becomes an em dash so the row keeps its shape. */
export function cell(value: unknown, max: number = 200): string {
  const text = line(value, max).replace(/\|/g, "\\|");
  return text === "" ? "—" : text;
}

/** Inline code. Backticks are removed so the value cannot close the span early. */
export function code(value: unknown, max: number = 80): string {
  const text = plain(value, max).replace(/`/g, "");
  return text === "" ? "—" : `\`${text}\``;
}

export function yesNo(value: unknown): string {
  return value === true ? "Yes" : "No";
}

export function heading(level: 1 | 2 | 3, text: unknown): string {
  const title = line(text, 120);
  return `${"#".repeat(level)} ${title === "" ? "Untitled" : title}`;
}

/** "**Label:** value", or an empty string when there is no value, so it drops out of the page. */
export function field(label: string, value: unknown, max: number = 500): string {
  const text = line(value, max);
  return text === "" ? "" : `**${label}:** ${text}`;
}

/** Rows must already be built with cell() and code(). */
export function table(headers: string[], rows: string[][]): string {
  if (rows.length === 0) return "_None defined._";
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.join(" | ")} |`),
  ].join("\n");
}

export function bullets(items: string[]): string {
  return items.length === 0 ? "_None defined._" : items.map((item) => `- ${item}`).join("\n");
}

/** Joins blocks with blank lines, skipping empty ones, and ends the file with one newline. */
export function page(...blocks: string[]): string {
  return `${blocks.filter((block) => block !== "").join("\n\n")}\n`;
}
