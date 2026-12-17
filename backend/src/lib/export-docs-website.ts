import type { WebsiteBlueprint } from "../db/schema/website-blueprint";
import type { ExportFile } from "./export-bundle";
import { bullets, cell, code, field, heading, line, page, table, yesNo } from "./export-markdown";

/**
 * Docs for a website blueprint:
 *   docs/site-map.md                pages, navigation, and every section of every page
 *   docs/forms-and-integrations.md  forms with their fields, and third-party integrations
 *   docs/design.md                  brief, look and feel, technical stack
 */

type Page = WebsiteBlueprint["pages"][number];

function siteMap(doc: WebsiteBlueprint): string {
  const pages = doc.pages ?? [];
  const sections = doc.sections ?? [];
  const byId = new Map<string, Page>(pages.map((item) => [item.id, item]));

  const ctaText = (target: string): string => {
    const linked = byId.get(target);
    return linked === undefined ? line(target, 200) : `${line(linked.name, 80)} (${code(linked.path)})`;
  };

  const overview = table(
    ["Page", "Path", "Title", "In menu", "Purpose"],
    pages.map((item) => [cell(item.name, 80), code(item.path), cell(item.title, 120), yesNo(item.in_nav), cell(item.purpose)]),
  );
  const menu = bullets(pages.filter((item) => item.in_nav).map((item) => `${line(item.name, 80)} (${code(item.path)})`));

  const details = pages.map((item) => {
    const own = sections.filter((section) => section.page_id === item.id);
    const blocks = own.map((section) => {
      const items = (section.items ?? []).map(
        (entry) => `${line(entry.title, 120)}${entry.description ? ` — ${line(entry.description)}` : ""}`,
      );
      const cta = section.cta_label
        ? `**Button:** ${line(section.cta_label, 60)}${section.cta_target ? ` → ${ctaText(section.cta_target)}` : ""}`
        : "";
      return page(
        heading(3, `${section.type}${section.heading ? `: ${line(section.heading, 80)}` : ""}`),
        line(section.body),
        items.length > 0 ? bullets(items) : "",
        cta,
      ).trimEnd();
    });
    return page(
      heading(2, `${item.name} (${item.path})`),
      field("Page title", item.title, 120),
      field("Meta description", item.meta_description, 200),
      field("Purpose", item.purpose),
      blocks.length > 0 ? blocks.join("\n\n") : "_No sections yet._",
    ).trimEnd();
  });

  return page(heading(1, "Site map"), overview, heading(2, "Menu order"), menu, ...details);
}

function formsAndIntegrations(doc: WebsiteBlueprint): string {
  const pages = doc.pages ?? [];
  const pageName = (id: string): string => {
    const found = pages.find((item) => item.id === id);
    return found === undefined ? "" : `${line(found.name, 80)} (${code(found.path)})`;
  };

  const forms = (doc.forms ?? []).map((form) =>
    page(
      heading(3, form.name),
      field("Purpose", form.purpose),
      form.placed_on ? `**Shown on:** ${pageName(form.placed_on)}` : "",
      `**Sends submissions to:** ${line(form.destination, 40)}`,
      table(
        ["Field", "Type", "Required"],
        (form.fields ?? []).map((entry) => [cell(entry.name, 80), code(entry.type), yesNo(entry.required)]),
      ),
    ).trimEnd(),
  );

  return page(
    heading(1, "Forms and integrations"),
    heading(2, "Forms"),
    forms.length > 0 ? forms.join("\n\n") : "_No forms defined._",
    heading(2, "Integrations"),
    table(
      ["Integration", "Purpose"],
      (doc.integrations ?? []).map((item) => [cell(item.name, 80), cell(item.purpose)]),
    ),
  );
}

function designDoc(doc: WebsiteBlueprint): string {
  const design = doc.design;
  const stack = doc.stack;
  const brief = doc.brief;
  return page(
    heading(1, "Design and stack"),
    heading(2, "Brief"),
    field("Goal", brief?.goal),
    field("Audience", brief?.audience),
    field("Tone", brief?.tone),
    heading(2, "Look and feel"),
    field("Style", design?.style),
    field("Heading font", design?.heading_font, 60),
    field("Body font", design?.body_font, 60),
    table(
      ["Colour role", "Hex"],
      (design?.palette ?? []).map((color) => [cell(color.role, 20), code(color.hex, 7)]),
    ),
    heading(2, "Technical stack"),
    field("Rendering", stack?.rendering, 20),
    field("Content management", stack?.cms, 20),
    field("Notes", stack?.notes),
  );
}

export function websiteDocs(doc: WebsiteBlueprint): ExportFile[] {
  return [
    { path: "docs/site-map.md", content: siteMap(doc) },
    { path: "docs/forms-and-integrations.md", content: formsAndIntegrations(doc) },
    { path: "docs/design.md", content: designDoc(doc) },
  ];
}
