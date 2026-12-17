import type { FilePlanGroup } from "../generator";
import type { StoredBuildSpec } from "../spec-schema";
import { expoRoutesFor, VISIBLE_TABS, type ExpoRoute } from "./expo-names";
import { camelOf, fieldNames, pascalOf } from "./web-names";

/**
 * The ordered groups of files the model writes for an Expo app (phase 14), one model call each:
 *   data     lib/data.ts, the sample rows (only when the spec has data types)
 *   screens  the views, two per call, so one call stays small
 * There is no shared group: the layout, theme and helper components are written by Synkrave itself
 * (expo-scaffold.ts). Export names and routes are decided here, in code, and written into the instructions.
 */

const SCREENS_PER_GROUP = 2;

function dataInstructions(spec: StoredBuildSpec): string {
  const lines = spec.data_types.map((dataType) => {
    const names = fieldNames(dataType.fields.map((f) => f.name));
    const fields = dataType.fields.map((f, i) => `${names[i]} (${f.type}, from "${f.name}")`).join(", ");
    return `- export const ${camelOf(dataType.id)}Rows: ${pascalOf(dataType.id)}[] with exactly ${dataType.sample_rows} realistic rows. Each row has a unique string id like "${camelOf(dataType.id)}-1" and these fields: ${fields}. The "${dataType.name}" data type.`;
  });
  return [
    'Write lib/data.ts: the sample data of the app. Import the types from "@/lib/types" (do not redefine them). Export exactly these arrays:',
    ...lines,
    "Notes: a field of type image holds a short text label or an emoji, never a URL. A field of type date holds an ISO date string. A field of type choice holds one of a few plausible values. Use plain data only, no functions.",
  ].join("\n");
}

function screenInstructions(spec: StoredBuildSpec, route: ExpoRoute, all: readonly ExpoRoute[]): string {
  const view = spec.views.find((v) => v.id === route.viewId);
  const features = spec.features.filter((f) => f.view_ids.includes(route.viewId));
  const dataNote =
    spec.data_types.length > 0
      ? `Sample data is available from "@/lib/data": ${spec.data_types.map((d) => `${camelOf(d.id)}Rows (${pascalOf(d.id)}[])`).join(", ")}. Use it where it fits this screen.`
      : "This app has no data module.";
  const hidden = all.slice(VISIBLE_TABS);
  const hiddenNote =
    route.name === "index" && hidden.length > 0
      ? `These screens are not in the tab bar, so link to them from this screen: ${hidden.map((r) => `${r.title} (${r.href})`).join(", ")}.`
      : "";
  const demoNote =
    route.name === "login"
      ? 'This is a DEMO sign-in screen with an email and a password field. It must say clearly on the screen "Demo only: nothing is sent or stored". On submit it only shows a friendly message that sign-in is not connected in this version.'
      : "";
  return [
    `File ${route.file}: the screen "${route.title}" (route ${route.href}).`,
    view === undefined ? "" : `Purpose: ${view.purpose}`,
    view !== undefined && view.elements.length > 0 ? `It should contain: ${view.elements.join("; ")}.` : "",
    features.length > 0 ? `Features that live on this screen:\n${features.map((f) => `- ${f.title}: ${f.description}`).join("\n")}` : "",
    dataNote,
    demoNote,
    hiddenNote,
  ]
    .filter((line) => line !== "")
    .join("\n");
}

export function expoPlan(spec: StoredBuildSpec): FilePlanGroup[] {
  const routes = expoRoutesFor(spec);
  const hasData = spec.data_types.length > 0;
  const contextPaths = hasData ? ["lib/types.ts", "lib/data.ts"] : [];

  const groups: FilePlanGroup[] = [];
  if (hasData) {
    groups.push({
      key: "data",
      title: "Sample data",
      paths: ["lib/data.ts"],
      contextPaths: ["lib/types.ts"],
      instructions: dataInstructions(spec),
    });
  }
  for (let i = 0; i < routes.length; i += SCREENS_PER_GROUP) {
    const chunk = routes.slice(i, i + SCREENS_PER_GROUP);
    groups.push({
      key: `screens-${i / SCREENS_PER_GROUP + 1}`,
      title: `Screens: ${chunk.map((r) => r.title).join(", ")}`,
      paths: chunk.map((r) => r.file),
      contextPaths,
      instructions: chunk.map((r) => screenInstructions(spec, r, routes)).join("\n\n"),
    });
  }
  return groups;
}
