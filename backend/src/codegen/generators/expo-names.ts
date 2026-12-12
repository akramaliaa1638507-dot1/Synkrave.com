import type { StoredBuildSpec } from "../spec-schema";
import { needsDemoLogin, routesFor } from "./web-names";

/**
 * Screens and routes for the Expo generator (phase 14). Built on the same deterministic route rules as
 * the Next.js generator (web-names.ts), so one spec gives the same screens on the web and on the phone.
 * Expo Router uses a file per screen: the home screen is app/index.tsx, the others app/<name>.tsx.
 */

export interface ExpoRoute {
  viewId: string;
  title: string;
  /** Route name in Expo Router: "index", "menu". */
  name: string;
  /** Link target: "/" or "/menu". */
  href: string;
  /** File the screen lives in. */
  file: string;
}

/** The tab bar shows this many screens. Any further screen exists but is reached by links, not by a tab. */
export const VISIBLE_TABS = 5;

export function expoRoutesFor(spec: StoredBuildSpec): ExpoRoute[] {
  const web = routesFor(spec);
  const routes: ExpoRoute[] = web.map((r) =>
    r.path === "/"
      ? { viewId: r.viewId, title: r.title, name: "index", href: "/", file: "app/index.tsx" }
      : { viewId: r.viewId, title: r.title, name: r.path.slice(1), href: r.path, file: `app/${r.path.slice(1)}.tsx` },
  );
  if (needsDemoLogin(spec, web)) {
    routes.push({ viewId: "demo_login", title: "Sign in", name: "login", href: "/login", file: "app/login.tsx" });
  }
  return routes;
}

/** A URL scheme for the app: lower case letters and digits, starting with a letter. */
export function schemeOf(packageName: string): string {
  const letters = packageName.replace(/[^a-z0-9]/g, "");
  return /^[a-z]/.test(letters) ? letters : `app${letters}`;
}
