import type { FilePlanGroup } from "../generator";
import type { StoredBuildSpec } from "../spec-schema";
import { camelOf, DEMO_LOGIN_ROUTE, fieldNames, needsDemoLogin, pascalOf, routesFor, type RoutePlan } from "./web-names";

/**
 * The ordered groups of files the model writes for a Next.js site (phase 11), one model call each:
 *   shared  the header and footer (and a labelled demo sign-in page when the spec asks for accounts)
 *   data    lib/data.ts, the sample rows (only when the spec has data types)
 *   pages   the views, two per call, so one call stays small
 * Everything the model must agree on (route paths, type names, export names) is decided here, in code,
 * and written into the instructions.
 */

const PAGES_PER_GROUP = 2;

function dataInstructions(spec: StoredBuildSpec): string {
  const lines = spec.data_types.map((dataType) => {
    const names = fieldNames(dataType.fields.map((f) => f.name));
    const fields = dataType.fields.map((f, i) => `${names[i]} (${f.type}, from "${f.name}")`).join(", ");
    return `- export const ${camelOf(dataType.id)}Rows: ${pascalOf(dataType.id)}[] with exactly ${dataType.sample_rows} realistic rows. Each row has a unique string id like "${camelOf(dataType.id)}-1" and these fields: ${fields}. The "${dataType.name}" data type.`;
  });
  return [
    'Write lib/data.ts: the sample data of the site. Import the types from "@/lib/types" (do not redefine them). Export exactly these arrays:',
    ...lines,
    "Notes: a field of type image holds a short text label or an emoji, never a URL. A field of type date holds an ISO date string. A field of type choice holds one of a few plausible values. Use plain data only, no functions.",
  ].join("\n");
}

function pageInstructions(spec: StoredBuildSpec, route: RoutePlan): string {
  const view = spec.views.find((v) => v.id === route.viewId);
  const features = spec.features.filter((f) => f.view_ids.includes(route.viewId));
  const dataNote =
    spec.data_types.length > 0
      ? `Sample data is available from "@/lib/data": ${spec.data_types.map((d) => `${camelOf(d.id)}Rows (${pascalOf(d.id)}[])`).join(", ")}. Use it where it fits this page.`
      : "This site has no data module.";
  return [
    `File ${route.file}: the page "${route.title}" at the URL ${route.path}.`,
    view === undefined ? "" : `Purpose: ${view.purpose}`,
    view !== undefined && view.elements.length > 0 ? `It should contain: ${view.elements.join("; ")}.` : "",
    features.length > 0 ? `Features that live on this page:\n${features.map((f) => `- ${f.title}: ${f.description}`).join("\n")}` : "",
    dataNote,
    `The site name and navigation are in "@/lib/site". The header and footer are added by the layout, so do not repeat them here. The page starts with one h1.`,
  ]
    .filter((line) => line !== "")
    .join("\n");
}

export function webPlan(spec: StoredBuildSpec): FilePlanGroup[] {
  const routes = routesFor(spec);
  const demoLogin = needsDemoLogin(spec, routes);
  const hasData = spec.data_types.length > 0;
  const contextPaths = ["lib/site.ts", ...(hasData ? ["lib/types.ts", "lib/data.ts"] : [])];

  const groups: FilePlanGroup[] = [];

  const sharedPaths = ["components/SiteHeader.tsx", "components/SiteFooter.tsx", ...(demoLogin ? [DEMO_LOGIN_ROUTE.file] : [])];
  groups.push({
    key: "shared",
    title: "Header and footer",
    paths: sharedPaths,
    contextPaths: ["lib/site.ts"],
    instructions: [
      'SiteHeader (components/SiteHeader.tsx): shows the site name as a link to "/" and the navigation links from navItems in "@/lib/site". It must work on a small phone (let the links wrap or use a simple toggle; a toggle needs "use client"). Highlighting the current page is optional.',
      "SiteFooter (components/SiteFooter.tsx): the site name, a one line description from siteSummary, and the current year.",
      ...(demoLogin
        ? [
            `${DEMO_LOGIN_ROUTE.file}: a sign-in page with an email and a password field. It is a DEMO and must say so clearly on the page ("Demo only: nothing is sent or stored"). On submit it only shows a friendly message that sign-in is not connected in this version.`,
          ]
        : []),
    ].join("\n"),
  });

  if (hasData) {
    groups.push({
      key: "data",
      title: "Sample data",
      paths: ["lib/data.ts"],
      contextPaths: ["lib/types.ts"],
      instructions: dataInstructions(spec),
    });
  }

  for (let i = 0; i < routes.length; i += PAGES_PER_GROUP) {
    const chunk = routes.slice(i, i + PAGES_PER_GROUP);
    groups.push({
      key: `pages-${i / PAGES_PER_GROUP + 1}`,
      title: `Pages: ${chunk.map((r) => r.title).join(", ")}`,
      paths: chunk.map((r) => r.file),
      contextPaths,
      instructions: chunk.map((r) => pageInstructions(spec, r)).join("\n\n"),
    });
  }
  return groups;
}
