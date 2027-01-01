import type { StoredBuildSpec } from "../spec-schema";

/**
 * Names and routes for the Next.js generator (phase 11). Pure and deterministic: the same spec always
 * gives the same routes, type names and field names, so the files Synkrave writes itself (nav, types)
 * and the files the model writes can rely on each other.
 */

const HOME_SLUGS = new Set(["home", "index", "landing", "main", "start"]);
const LOGIN_SLUGS = new Set(["login", "log-in", "sign-in", "signin", "signup", "sign-up", "register"]);
const RESERVED_SLUGS = new Set(["api", "_next", "static", "public", "my-account", "reset-password"]);

/** "view_menu_page" becomes "menu-page". Ids only contain a to z, 0 to 9 and underscore, so this cannot collide. */
export function slugOf(id: string): string {
  const base = id
    .replace(/^[a-z]+_/, "")
    .replace(/_/g, "-")
    .replace(/^-+|-+$/g, "");
  const slug = base === "" ? "page" : base;
  return RESERVED_SLUGS.has(slug) ? `${slug}-page` : slug;
}

function words(text: string): string[] {
  return text.split(/[^A-Za-z0-9]+/).filter((w) => w !== "");
}

/** "data_menu_item" or "Menu item" becomes "MenuItem". Never empty, never starts with a digit. */
export function pascalOf(text: string): string {
  const joined = words(text.replace(/^[a-z]+_/, ""))
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join("");
  const safe = joined === "" ? "Item" : joined;
  return /^[0-9]/.test(safe) ? `T${safe}` : safe;
}

/** "MenuItem" becomes "menuItem". */
export function camelOf(text: string): string {
  const pascal = pascalOf(text);
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

/** A field name as a property name: "Price (USD)" becomes "priceUsd". Unique inside one data type. */
export function fieldNames(names: readonly string[]): string[] {
  const used = new Set<string>(["id"]);
  return names.map((name, index) => {
    let ident = words(name).length === 0 ? "" : camelOf(name);
    if (ident === "" || ident === "id") ident = `field${index + 1}`;
    let candidate = ident;
    let n = 2;
    while (used.has(candidate)) {
      candidate = `${ident}${n}`;
      n += 1;
    }
    used.add(candidate);
    return candidate;
  });
}

export interface RoutePlan {
  viewId: string;
  title: string;
  /** URL path: "/" or "/menu". */
  path: string;
  /** File the page lives in. */
  file: string;
}

/** One route per view. The first view that looks like a home page (or else the first view) is "/". */
export function routesFor(spec: StoredBuildSpec): RoutePlan[] {
  const views = spec.views;
  const homeIndex = Math.max(
    0,
    views.findIndex((v) => HOME_SLUGS.has(slugOf(v.id))),
  );
  return views.map((view, index) => {
    if (index === homeIndex) {
      return { viewId: view.id, title: view.title, path: "/", file: "app/page.tsx" };
    }
    const slug = slugOf(view.id);
    return { viewId: view.id, title: view.title, path: `/${slug}`, file: `app/${slug}/page.tsx` };
  });
}

/** Used by the mobile app generator: accounts asked for, but no screen is a sign-in screen yet. */
export function needsDemoLogin(spec: StoredBuildSpec, routes: readonly RoutePlan[]): boolean {
  // With a website beside it, the app gets real accounts instead (expo-accounts.ts).
  if (spec.kind === "website_app") return false;
  return spec.accounts.needs_login && !routes.some((r) => LOGIN_SLUGS.has(r.path.slice(1)));
}

/** A short name for npm: lower case, a to z, 0 to 9 and dashes. */
export function packageNameOf(appName: string): string {
  const slug = words(appName)
    .map((w) => w.toLowerCase())
    .join("-")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return slug === "" || /^[0-9]/.test(slug) ? `site-${slug}`.replace(/-+$/g, "") || "generated-site" : slug;
}

/** Text that is safe on one line of markdown or a comment: no line breaks, backticks or angle brackets. */
export function plainLine(text: string): string {
  return text
    .replace(/[\r\n`<>]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
