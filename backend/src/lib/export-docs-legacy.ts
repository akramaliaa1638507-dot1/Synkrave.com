import type { Blueprint } from "../db/schema/blueprint";
import type { ExportFile } from "./export-bundle";
import { cell, code, heading, line, page, table, yesNo } from "./export-markdown";

/**
 * Docs for a legacy (v1) app blueprint, the shape every project had before the three categories:
 *   docs/data-model.md       every entity with its fields
 *   docs/api.md              the planned API routes
 *   docs/pages-and-flows.md  screens and user flows
 */

function dataModel(doc: Blueprint): string {
  const entities = (doc.entities ?? []).map((entity) =>
    page(
      heading(2, entity.name),
      table(
        ["Field", "Type", "Required"],
        (entity.fields ?? []).map((item) => [code(item.name, 60), code(item.type, 40), yesNo(item.required)]),
      ),
    ).trimEnd(),
  );
  return page(heading(1, "Data model"), entities.length > 0 ? entities.join("\n\n") : "_No entities defined._");
}

function apiDoc(doc: Blueprint): string {
  return page(
    heading(1, "API"),
    table(
      ["Method", "Route", "Description"],
      (doc.apis ?? []).map((item) => [code(item.method, 10), code(item.route, 200), cell(item.description)]),
    ),
  );
}

function pagesAndFlows(doc: Blueprint): string {
  const flows = (doc.user_flows ?? []).map((flow) => {
    const steps = (flow.steps ?? []).map((step, index) => `${index + 1}. ${line(step)}`);
    return page(heading(3, flow.name), steps.length > 0 ? steps.join("\n") : "_No steps yet._").trimEnd();
  });
  return page(
    heading(1, "Pages and user flows"),
    heading(2, "Pages"),
    table(
      ["Page", "Route", "Description"],
      (doc.pages ?? []).map((item) => [cell(item.name, 80), item.route ? code(item.route, 200) : "—", cell(item.description)]),
    ),
    heading(2, "User flows"),
    flows.length > 0 ? flows.join("\n\n") : "_No user flows defined._",
  );
}

export function legacyDocs(doc: Blueprint): ExportFile[] {
  return [
    { path: "docs/data-model.md", content: dataModel(doc) },
    { path: "docs/api.md", content: apiDoc(doc) },
    { path: "docs/pages-and-flows.md", content: pagesAndFlows(doc) },
  ];
}
