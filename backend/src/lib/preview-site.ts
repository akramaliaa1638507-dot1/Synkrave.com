import { blueprintKindOf, isUsableBlueprint, validateKindBlueprint } from "../db/schema/blueprint-kinds";
import type { WebsiteBlueprint } from "../db/schema/website-blueprint";
import { ExportBundleError, assembleBundle, slugifyName, type ExportFile } from "./export-bundle";
import { HttpError } from "./http";

/**
 * Preview site generator: turns a WEBSITE blueprint into a small static site that can be
 * uploaded to Vercel as a preview.
 *
 *   buildPreviewSite({ projectName, blueprint }) -> PreviewSite { slug, files, totalBytes, pageCount }
 *   supportsPreview(blueprint)                   -> boolean (use it to show or hide the Deploy button)
 *
 * Business rule: only the "website" kind gets a preview. Automation and agent blueprints (and
 * legacy v1 blueprints) are refused with `preview_not_supported`, so the route never has to
 * repeat that check and the frontend can use supportsPreview() to hide the button.
 *
 * Like export-bundle.ts this module is pure: no database, no network, no clock, no randomness.
 * The same blueprint always produces byte-identical files. It does not talk to Vercel. The
 * next steps plug into `files` without changing this file:
 *   vercel-api.ts      uploads `files` to the Vercel deployments API with the person's token
 *   route              POST /api/projects/:projectId/deploy/vercel
 *
 * What gets generated (one folder per page, so URLs are clean: /pricing/):
 *   index.html                  home page (the page whose path is "/")
 *   <path>/index.html           every other page
 *   assets/preview.css          one shared stylesheet driven by the blueprint palette
 *   vercel.json                 static settings: clean URLs, security headers, noindex
 *
 * Safety:
 *   - Every blueprint string is HTML-escaped. Nothing from the blueprint is ever written as markup.
 *   - Links are limited to internal pages, http(s) and mailto. Anything else becomes "#".
 *   - Colours must be #rrggbb and fonts are reduced to plain letters, so no CSS can be injected.
 *   - No scripts and no external requests (no CDN, no web fonts), so a preview can't leak a
 *     visitor's IP and has nothing to break.
 *   - Forms are visual only and cannot submit. The preview says so on the page.
 *   - Previews are marked noindex so they stay out of search engines.
 */

export interface PreviewSiteInput {
  projectName: string;
  /** A stored blueprint. Anything other than a website blueprint is refused. */
  blueprint: unknown;
}

export interface PreviewSite {
  /** URL-safe project name, handy as the Vercel project name base. */
  slug: string;
  files: ExportFile[];
  totalBytes: number;
  pageCount: number;
}

export class PreviewSiteError extends Error {
  readonly code: "preview_not_supported" | "invalid_blueprint" | "preview_too_large" | "preview_failed";

  constructor(code: PreviewSiteError["code"], message: string) {
    super(message);
    this.name = "PreviewSiteError";
    this.code = code;
  }
}

/** Maps this module's errors to HTTP errors, the same way export-http.ts does for exports. */
export function previewErrorToHttp(error: unknown): unknown {
  if (!(error instanceof PreviewSiteError)) {
    return error;
  }
  switch (error.code) {
    case "preview_not_supported":
      return new HttpError(422, "preview_not_supported", error.message);
    case "invalid_blueprint":
      return new HttpError(422, "nothing_to_preview", error.message);
    case "preview_too_large":
      return new HttpError(413, "preview_too_large", error.message);
    default:
      return new HttpError(500, "preview_failed", "Couldn't build the preview.");
  }
}

/** True only for a website blueprint. Cheap and safe to call on any stored value. */
export function supportsPreview(blueprint: unknown): boolean {
  return blueprintKindOf(blueprint) === "website";
}

/* -------------------------------------------------------------------------- */
/* Text, link and style safety                                                */
/* -------------------------------------------------------------------------- */

type Page = WebsiteBlueprint["pages"][number];
type Section = WebsiteBlueprint["sections"][number];
type Form = WebsiteBlueprint["forms"][number];

const CONTROL_CHARS_KEEP_NEWLINE = /[\u0000-\u0009\u000b-\u001f\u007f]/g;

function escapeHtml(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(CONTROL_CHARS_KEEP_NEWLINE, " ")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Single-line text: whitespace collapsed, then escaped. */
function inline(value: unknown): string {
  if (typeof value !== "string") return "";
  return escapeHtml(value.replace(/\s+/g, " ").trim());
}

/** Paragraph text: blank lines split paragraphs, single line breaks become <br>. */
function paragraphs(value: unknown): string {
  if (typeof value !== "string" || value.trim() === "") return "";
  return value
    .trim()
    .split(/\n\s*\n/)
    .map((part) => `<p>${escapeHtml(part.trim()).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

const SAFE_EXTERNAL_URL = /^(https?:\/\/[^\s"'<>`]+|mailto:[^\s"'<>`]+)$/i;

/** Internal page links use clean folder URLs with a trailing slash. */
function pageHref(path: string): string {
  const segments = path.split("/").filter((segment) => segment !== "");
  return segments.length === 0 ? "/" : `/${segments.join("/")}/`;
}

/** A page id, a safe external URL, or "#". Never a javascript: or data: link. */
function resolveTarget(target: string, pagesById: Map<string, Page>): string {
  const value = (target ?? "").trim();
  if (value === "") return "#";
  const linked = pagesById.get(value);
  if (linked !== undefined) return pageHref(linked.path);
  return SAFE_EXTERNAL_URL.test(value) ? escapeHtml(value) : "#";
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

const DEFAULT_PALETTE = {
  primary: "#2563eb",
  secondary: "#1e293b",
  accent: "#f59e0b",
  background: "#ffffff",
  text: "#0f172a",
} as const;

type PaletteRole = keyof typeof DEFAULT_PALETTE;

function paletteOf(doc: WebsiteBlueprint): Record<PaletteRole, string> {
  const result: Record<PaletteRole, string> = { ...DEFAULT_PALETTE };
  for (const entry of doc.design?.palette ?? []) {
    if (entry.role in result && HEX_COLOR.test(entry.hex)) {
      result[entry.role as PaletteRole] = entry.hex.toLowerCase();
    }
  }
  return result;
}

function channel(hex: string, offset: number): number {
  return parseInt(hex.slice(offset, offset + 2), 16);
}

/** Black or white, whichever reads better on top of `hex` (WCAG relative luminance). */
function readableOn(hex: string): string {
  const linear = (value: number): number => {
    const s = value / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const luminance = 0.2126 * linear(channel(hex, 1)) + 0.7152 * linear(channel(hex, 3)) + 0.0722 * linear(channel(hex, 5));
  return luminance > 0.4 ? "#0b1220" : "#ffffff";
}

/** Mixes `hex` toward white by `amount` (0 to 1). Used for soft backgrounds and borders. */
function tint(hex: string, amount: number): string {
  const mix = (offset: number): string =>
    Math.round(channel(hex, offset) + (255 - channel(hex, offset)) * amount)
      .toString(16)
      .padStart(2, "0");
  return `#${mix(1)}${mix(3)}${mix(5)}`;
}

/** A font family list that cannot break out of the declaration. Unknown names fall back to system fonts. */
function fontStack(name: string, fallback: string): string {
  const clean = (name ?? "").replace(/[^A-Za-z0-9 \-]/g, "").trim().slice(0, 60);
  return clean === "" ? fallback : `"${clean}", ${fallback}`;
}

const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

/* -------------------------------------------------------------------------- */
/* Stylesheet                                                                 */
/* -------------------------------------------------------------------------- */

function buildStylesheet(doc: WebsiteBlueprint): string {
  const colors = paletteOf(doc);
  const onPrimary = readableOn(colors.primary);
  const onAccent = readableOn(colors.accent);
  const onSecondary = readableOn(colors.secondary);
  const headingFont = fontStack(doc.design?.heading_font ?? "", SANS);
  const bodyFont = fontStack(doc.design?.body_font ?? "", SANS);

  return `:root {
  --primary: ${colors.primary};
  --on-primary: ${onPrimary};
  --secondary: ${colors.secondary};
  --on-secondary: ${onSecondary};
  --accent: ${colors.accent};
  --on-accent: ${onAccent};
  --bg: ${colors.background};
  --text: ${colors.text};
  --soft: ${tint(colors.primary, 0.92)};
  --line: ${tint(colors.text, 0.82)};
  --muted: ${tint(colors.text, 0.35)};
  --heading-font: ${headingFont};
  --body-font: ${bodyFont};
}
*, *::before, *::after { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body { margin: 0; background: var(--bg); color: var(--text); font-family: var(--body-font); line-height: 1.6; -webkit-text-size-adjust: 100%; }
h1, h2, h3 { font-family: var(--heading-font); line-height: 1.2; margin: 0 0 0.6em; }
h1 { font-size: clamp(2rem, 5vw, 3.25rem); }
h2 { font-size: clamp(1.5rem, 3.5vw, 2.25rem); }
h3 { font-size: 1.125rem; }
p { margin: 0 0 1em; }
a { color: var(--primary); }
img { max-width: 100%; height: auto; }
.wrap { width: 100%; max-width: 1080px; margin: 0 auto; padding: 0 20px; }
.preview-bar { background: var(--secondary); color: var(--on-secondary); font-size: 0.8125rem; text-align: center; padding: 6px 12px; }
.site-header { border-bottom: 1px solid var(--line); background: var(--bg); position: sticky; top: 0; z-index: 10; }
.site-header .wrap { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; padding-top: 14px; padding-bottom: 14px; }
.brand { font-family: var(--heading-font); font-weight: 700; font-size: 1.125rem; color: var(--text); text-decoration: none; }
.nav { display: flex; gap: 6px 18px; flex-wrap: wrap; }
.nav a { color: var(--text); text-decoration: none; padding: 4px 0; border-bottom: 2px solid transparent; }
.nav a:hover, .nav a[aria-current="page"] { border-bottom-color: var(--primary); }
main { min-height: 60vh; }
section { padding: 56px 0; border-bottom: 1px solid var(--line); }
section:last-of-type { border-bottom: 0; }
.lead { font-size: 1.125rem; color: var(--muted); max-width: 680px; }
.hero { background: var(--soft); text-align: center; padding: 88px 0; }
.hero .lead { margin-left: auto; margin-right: auto; }
.cta-band { background: var(--secondary); color: var(--on-secondary); text-align: center; }
.cta-band .lead { color: inherit; opacity: 0.85; margin-left: auto; margin-right: auto; }
.button { display: inline-block; background: var(--primary); color: var(--on-primary); padding: 12px 22px; border-radius: 8px; text-decoration: none; font-weight: 600; border: 0; font: inherit; font-weight: 600; cursor: pointer; }
.cta-band .button { background: var(--accent); color: var(--on-accent); }
.grid { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); margin-top: 28px; }
.card { border: 1px solid var(--line); border-radius: 12px; padding: 20px; background: var(--bg); }
.card p { margin: 0; color: var(--muted); }
.stat .value { font-family: var(--heading-font); font-size: 1.75rem; font-weight: 700; color: var(--primary); display: block; }
.quote { font-style: italic; }
.faq { margin-top: 24px; max-width: 760px; }
details { border-bottom: 1px solid var(--line); padding: 14px 0; }
summary { cursor: pointer; font-weight: 600; }
details p { margin: 10px 0 0; color: var(--muted); }
.actions { margin-top: 24px; }
form.preview-form { margin-top: 28px; max-width: 520px; border: 1px solid var(--line); border-radius: 12px; padding: 20px; }
.field { margin-bottom: 14px; display: block; }
.field span { display: block; font-weight: 600; margin-bottom: 4px; font-size: 0.9375rem; }
.field input, .field select, .field textarea { width: 100%; font: inherit; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); }
.field.check { display: flex; align-items: center; gap: 8px; }
.field.check span { margin: 0; }
.field.check input { width: auto; }
.form-note { font-size: 0.8125rem; color: var(--muted); margin: 12px 0 0; }
.empty { color: var(--muted); }
footer { border-top: 1px solid var(--line); padding: 28px 0; color: var(--muted); font-size: 0.875rem; }
@media (max-width: 600px) { section { padding: 40px 0; } .hero { padding: 56px 0; } }
`;
}

/* -------------------------------------------------------------------------- */
/* Sections and forms                                                         */
/* -------------------------------------------------------------------------- */

const FIELD_INPUT_TYPES: Record<string, string> = {
  text: "text",
  email: "email",
  phone: "tel",
  date: "date",
  file: "file",
};

function renderForm(form: Form): string {
  const fields = (form.fields ?? []).map((entry, index) => {
    const id = `f-${inline(form.id)}-${index}`;
    const label = inline(entry.name);
    const star = entry.required ? " *" : "";
    if (entry.type === "textarea") {
      return `<label class="field"><span>${label}${star}</span><textarea id="${id}" rows="4" disabled></textarea></label>`;
    }
    if (entry.type === "select") {
      return `<label class="field"><span>${label}${star}</span><select id="${id}" disabled><option>Select…</option></select></label>`;
    }
    if (entry.type === "checkbox") {
      return `<label class="field check"><input id="${id}" type="checkbox" disabled><span>${label}${star}</span></label>`;
    }
    const type = FIELD_INPUT_TYPES[entry.type] ?? "text";
    return `<label class="field"><span>${label}${star}</span><input id="${id}" type="${type}" disabled></label>`;
  });

  return [
    `<form class="preview-form" aria-label="${inline(form.name)}">`,
    `<h3>${inline(form.name)}</h3>`,
    form.purpose ? `<p class="lead" style="font-size:1rem">${inline(form.purpose)}</p>` : "",
    ...fields,
    `<button class="button" type="button" disabled>Send</button>`,
    `<p class="form-note">Preview only. This form doesn't send anything.</p>`,
    `</form>`,
  ].join("");
}

function renderItems(section: Section): string {
  const items = section.items ?? [];
  if (items.length === 0) return "";

  if (section.type === "faq") {
    const rows = items.map(
      (item) => `<details><summary>${inline(item.title)}</summary>${paragraphs(item.description)}</details>`,
    );
    return `<div class="faq">${rows.join("")}</div>`;
  }

  const cardClass = section.type === "stats" ? "card stat" : "card";
  const cards = items.map((item) => {
    if (section.type === "stats") {
      return `<div class="${cardClass}"><span class="value">${inline(item.title)}</span><p>${inline(item.description)}</p></div>`;
    }
    if (section.type === "testimonials") {
      return `<div class="${cardClass}"><p class="quote">${inline(item.description)}</p><h3 style="margin:12px 0 0">${inline(item.title)}</h3></div>`;
    }
    return `<div class="${cardClass}"><h3>${inline(item.title)}</h3>${item.description ? `<p>${inline(item.description)}</p>` : ""}</div>`;
  });
  return `<div class="grid">${cards.join("")}</div>`;
}

function renderSection(
  section: Section,
  context: { isFirstOnHome: boolean; pagesById: Map<string, Page>; forms: Form[] },
): string {
  const isHero = section.type === "hero";
  const level = isHero && context.isFirstOnHome ? "h1" : "h2";
  const heading = section.heading ? `<${level}>${inline(section.heading)}</${level}>` : "";
  const body = section.body ? `<div class="lead">${paragraphs(section.body)}</div>` : "";
  const button =
    section.cta_label !== ""
      ? `<div class="actions"><a class="button" href="${resolveTarget(section.cta_target, context.pagesById)}">${inline(section.cta_label)}</a></div>`
      : "";
  const forms = context.forms.map(renderForm).join("");

  const classes = isHero ? "hero" : section.type === "cta" ? "cta-band" : `type-${section.type}`;
  return `<section id="${escapeHtml(section.id)}" class="${classes}"><div class="wrap">${heading}${body}${renderItems(section)}${forms}${button}</div></section>`;
}

/* -------------------------------------------------------------------------- */
/* Pages                                                                      */
/* -------------------------------------------------------------------------- */

function renderPage(doc: WebsiteBlueprint, page: Page, pagesById: Map<string, Page>): string {
  const pageSections = (doc.sections ?? []).filter((section) => section.page_id === page.id);
  const pageForms = (doc.forms ?? []).filter((form) => form.placed_on === page.id);
  const isHome = page.path === "/";

  // Forms go inside the first contact section when the page has one, otherwise after the last section.
  const contactIndex = pageSections.findIndex((section) => section.type === "contact");

  const blocks = pageSections.map((section, index) =>
    renderSection(section, {
      isFirstOnHome: isHome && index === 0,
      pagesById,
      forms: index === contactIndex ? pageForms : [],
    }),
  );
  if (contactIndex === -1 && pageForms.length > 0) {
    blocks.push(`<section><div class="wrap">${pageForms.map(renderForm).join("")}</div></section>`);
  }
  if (blocks.length === 0) {
    const text = page.purpose ? paragraphs(page.purpose) : `<p class="empty">This page has no content yet.</p>`;
    blocks.push(`<section><div class="wrap"><h1>${inline(page.title)}</h1><div class="lead">${text}</div></div></section>`);
  }

  const nav = (doc.pages ?? [])
    .filter((item) => item.in_nav)
    .map((item) => {
      const current = item.id === page.id ? ' aria-current="page"' : "";
      return `<a href="${pageHref(item.path)}"${current}>${inline(item.name)}</a>`;
    })
    .join("");

  const description = (page.meta_description || doc.summary || "").replace(/\s+/g, " ").trim().slice(0, 200);

  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${inline(page.title)} | ${inline(doc.app_name)}</title>`,
    description === "" ? "" : `<meta name="description" content="${escapeHtml(description)}">`,
    '<meta name="robots" content="noindex, nofollow">',
    '<link rel="stylesheet" href="/assets/preview.css">',
    "</head>",
    "<body>",
    '<div class="preview-bar">Preview built with Synkrave. Content and design are a draft.</div>',
    `<header class="site-header"><div class="wrap"><a class="brand" href="/">${inline(doc.app_name)}</a><nav class="nav" aria-label="Main">${nav}</nav></div></header>`,
    `<main>${blocks.join("\n")}</main>`,
    `<footer><div class="wrap">${inline(doc.app_name)} &middot; Preview generated by Synkrave</div></footer>`,
    "</body>",
    "</html>",
    "",
  ]
    .filter((row) => row !== "")
    .join("\n");
}

/** "/about" -> "about/index.html", "/" -> "index.html". Segments are already lowercase a-z, 0-9 and "-". */
function pageFilePath(path: string): string {
  const segments = path.split("/").filter((segment) => segment !== "");
  return segments.length === 0 ? "index.html" : `${segments.join("/")}/index.html`;
}

/* -------------------------------------------------------------------------- */
/* Vercel settings                                                            */
/* -------------------------------------------------------------------------- */

function buildVercelConfig(): string {
  const config = {
    $schema: "https://openapi.vercel.sh/vercel.json",
    cleanUrls: true,
    trailingSlash: true,
    headers: [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
    ],
  };
  return `${JSON.stringify(config, null, 2)}\n`;
}

/* -------------------------------------------------------------------------- */
/* Public entry point                                                         */
/* -------------------------------------------------------------------------- */

export function buildPreviewSite(input: PreviewSiteInput): PreviewSite {
  if (!supportsPreview(input.blueprint)) {
    throw new PreviewSiteError(
      "preview_not_supported",
      "Only website blueprints can be deployed as a preview.",
    );
  }

  const checked = validateKindBlueprint(input.blueprint);
  if (!checked.success || checked.data === null || checked.kind !== "website") {
    throw new PreviewSiteError("invalid_blueprint", "This website blueprint isn't valid, so it can't be previewed.");
  }
  const doc = checked.data as WebsiteBlueprint;

  if (!isUsableBlueprint(doc)) {
    throw new PreviewSiteError("invalid_blueprint", "This website needs at least one page with a section before it can be previewed.");
  }

  const pages = doc.pages ?? [];
  const pagesById = new Map<string, Page>(pages.map((page) => [page.id, page]));

  // Two stored paths can collapse to the same folder ("/about" and "/about/"). Refuse instead of overwriting.
  const filePaths = new Set<string>();
  for (const page of pages) {
    const filePath = pageFilePath(page.path);
    if (filePaths.has(filePath)) {
      throw new PreviewSiteError("invalid_blueprint", `Two pages share the path ${page.path}. Give each page its own path.`);
    }
    filePaths.add(filePath);
  }
  if (!filePaths.has("index.html")) {
    throw new PreviewSiteError("invalid_blueprint", "A site needs a home page with path / before it can be previewed.");
  }

  const files: ExportFile[] = [
    ...pages.map((page) => ({ path: pageFilePath(page.path), content: renderPage(doc, page, pagesById) })),
    { path: "assets/preview.css", content: buildStylesheet(doc) },
    { path: "vercel.json", content: buildVercelConfig() },
  ];

  const slug = slugifyName((input.projectName ?? "").replace(/\s+/g, " ").trim() || doc.app_name);

  try {
    const bundle = assembleBundle(slug, "website", files);
    return { slug: bundle.slug, files: bundle.files, totalBytes: bundle.totalBytes, pageCount: pages.length };
  } catch (error) {
    if (error instanceof ExportBundleError) {
      throw new PreviewSiteError(
        error.code === "bundle_too_large" ? "preview_too_large" : "preview_failed",
        error.message,
      );
    }
    throw error;
  }
}
