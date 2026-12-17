import type { AppBlueprint } from "../db/schema/app-blueprint";
import type { WebPlatformBlueprint } from "../db/schema/web-platform-blueprint";
import type { WebsiteAppBlueprint } from "../db/schema/website-app-blueprint";
import type { WebsiteBlueprint } from "../db/schema/website-blueprint";
import type { ExportFile } from "./export-bundle";
import { websiteDocs } from "./export-docs-website";
import { bullets, cell, code, field, heading, line, page, table, yesNo } from "./export-markdown";

/**
 * Docs for the app kinds:
 *   docs/app-screens.md   every screen with its route, navigation and blocks
 *   docs/data-and-api.md  the data models and the Express endpoints (shared by website and app)
 *   docs/design.md        brief, look and feel and the fixed technical stack
 *
 * A web platform (website with login and data, no app) gets the website docs plus data-and-api.md and
 * its own docs/design.md. A website+app project also gets the website docs (docs/site-map.md and
 * docs/forms-and-integrations.md). Its docs/design.md replaces the website one, because the stack
 * names both front ends and the one backend they share.
 */

type DocShape = Pick<AppBlueprint, "screens" | "blocks" | "models" | "endpoints" | "integrations" | "brief" | "design">;

function appScreens(doc: DocShape): string {
  const screens = doc.screens ?? [];
  const blocks = doc.blocks ?? [];
  const byId = new Map(screens.map((item) => [item.id, item]));
  const modelName = new Map((doc.models ?? []).map((item) => [item.id, item.name]));

  const target = (value: string): string => {
    const linked = byId.get(value);
    return linked === undefined ? line(value, 200) : `${line(linked.name, 80)} (${code(linked.route)})`;
  };

  const overview = table(
    ["Screen", "Route", "Navigation", "Needs login", "Purpose"],
    screens.map((item) => [cell(item.name, 80), code(item.route), cell(item.nav, 20), yesNo(item.requires_login), cell(item.purpose)]),
  );
  const tabs = bullets(screens.filter((item) => item.nav === "tab").map((item) => `${line(item.name, 80)} (${code(item.route)})`));

  const details = screens.map((item) => {
    const own = blocks.filter((block) => block.screen_id === item.id);
    const parts = own.map((block) => {
      const entries = (block.items ?? []).map(
        (entry) => `${line(entry.title, 120)}${entry.description ? ` — ${line(entry.description)}` : ""}`,
      );
      const action = block.action_label
        ? `**Button:** ${line(block.action_label, 60)}${block.action_target ? ` → ${target(block.action_target)}` : ""}`
        : "";
      const source = block.data_model ? `**Data:** ${line(modelName.get(block.data_model) ?? block.data_model, 80)}` : "";
      return page(
        heading(3, `${block.type}${block.heading ? `: ${line(block.heading, 80)}` : ""}`),
        line(block.body),
        entries.length > 0 ? bullets(entries) : "",
        source,
        action,
      ).trimEnd();
    });
    return page(
      heading(2, `${line(item.name, 80)} (${line(item.route, 80)})`),
      field("Title", item.title, 120),
      field("Purpose", item.purpose),
      parts.length > 0 ? parts.join("\n\n") : "_No blocks defined._",
    ).trimEnd();
  });

  return page(heading(1, "App screens"), heading(2, "All screens"), overview, heading(2, "Bottom tab bar"), tabs, details.join("\n\n"));
}

function dataAndApi(doc: Pick<DocShape, "models" | "endpoints" | "integrations">): string {
  const models = doc.models ?? [];
  const endpoints = doc.endpoints ?? [];
  const modelName = new Map(models.map((item) => [item.id, item.name]));

  const modelBlocks = models.map((item) =>
    page(
      heading(3, item.name),
      field("Purpose", item.purpose),
      table(
        ["Field", "Type", "Required"],
        (item.fields ?? []).map((entry) => [cell(entry.name, 80), code(entry.type, 20), yesNo(entry.required)]),
      ),
    ).trimEnd(),
  );

  return page(
    heading(1, "Data and API"),
    "One Node.js Express backend serves every front end of this project.",
    heading(2, "Data models"),
    modelBlocks.length > 0 ? modelBlocks.join("\n\n") : "_No models defined._",
    heading(2, "API endpoints"),
    table(
      ["Method", "Path", "Who can call it", "Model", "Purpose"],
      endpoints.map((item) => [
        code(item.method, 10),
        code(item.path, 120),
        cell(item.auth, 20),
        cell(item.model_id ? (modelName.get(item.model_id) ?? item.model_id) : "", 80),
        cell(item.purpose),
      ]),
    ),
    heading(2, "Integrations"),
    table(
      ["Integration", "Purpose"],
      (doc.integrations ?? []).map((item) => [cell(item.name, 80), cell(item.purpose)]),
    ),
  );
}

function designDoc(doc: Pick<DocShape, "brief" | "design">, stack: Array<[string, unknown]>, notes: unknown): string {
  const design = doc.design;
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
    ...stack.map(([label, value]) => field(label, value, 80)),
    field("Notes", notes),
  );
}

export function appDocs(doc: AppBlueprint): ExportFile[] {
  const stack = doc.stack;
  return [
    { path: "docs/app-screens.md", content: appScreens(doc) },
    { path: "docs/data-and-api.md", content: dataAndApi(doc) },
    {
      path: "docs/design.md",
      content: designDoc(
        doc,
        [
          ["App", "React Native (Expo)"],
          ["Backend", "Node.js Express"],
          ["Platforms", (stack?.platforms ?? []).join(", ")],
          ["Sign-in", stack?.login],
        ],
        stack?.notes,
      ),
    },
  ];
}

export function websiteAppDocs(doc: WebsiteAppBlueprint): ExportFile[] {
  const stack = doc.stack;
  const websiteFiles = websiteDocs(doc as unknown as WebsiteBlueprint).filter((file) => file.path !== "docs/design.md");
  return [
    ...websiteFiles,
    { path: "docs/app-screens.md", content: appScreens(doc) },
    { path: "docs/data-and-api.md", content: dataAndApi(doc) },
    {
      path: "docs/design.md",
      content: designDoc(
        doc,
        [
          ["Website", "Next.js"],
          ["Website rendering", stack?.web_rendering],
          ["App", "React Native (Expo)"],
          ["Backend (shared by website and app)", "Node.js Express"],
          ["Platforms", (stack?.platforms ?? []).join(", ")],
          ["Sign-in", stack?.login],
        ],
        stack?.notes,
      ),
    },
  ];
}

export function webPlatformDocs(doc: WebPlatformBlueprint): ExportFile[] {
  const stack = doc.stack;
  const websiteFiles = websiteDocs(doc as unknown as WebsiteBlueprint).filter((file) => file.path !== "docs/design.md");
  return [
    ...websiteFiles,
    { path: "docs/data-and-api.md", content: dataAndApi(doc) },
    {
      path: "docs/design.md",
      content: designDoc(
        doc,
        [
          ["Website", "Next.js"],
          ["Website rendering", stack?.web_rendering],
          ["Backend", "Node.js Express"],
          ["Sign-in", stack?.login],
        ],
        stack?.notes,
      ),
    },
  ];
}
