import { Platform } from "react-native";

/**
 * Sends the app's JavaScript errors to Sentry (review R2-5). Off unless EXPO_PUBLIC_SENTRY_DSN was
 * set when the app was built. No native SDK: crashes in native code are NOT caught, and stack traces
 * point into the bundled file. Only the error's name, message and stack are sent; no user, no prompt.
 */

const DSN = (process.env.EXPO_PUBLIC_SENTRY_DSN ?? "").trim();
const MAX_REPORTS = 10; // per app start, so an error in a loop cannot flood the account

let sent = 0;

function target(dsn: string): string | null {
  const match = /^https:\/\/([^@:/]+)(?::[^@]*)?@([^/]+)\/(\d+)$/.exec(dsn);
  return match === null ? null : `https://${match[2]}/api/${match[3]}/envelope/?sentry_key=${match[1]}&sentry_version=7`;
}

// Email addresses and long tokens can end up inside error messages. Take them out before sending.
const scrub = (text: string) =>
  text.replace(/[^\s"'<>]+@[^\s"'<>]+\.[A-Za-z]{2,}/g, "[email]").replace(/[A-Za-z0-9_-]{32,}/g, "[long value]");

export function reportCrash(error: unknown, where: "render" | "global"): void {
  const url = target(DSN);
  if (url === null || sent >= MAX_REPORTS) return;
  sent += 1;
  const known = error instanceof Error ? error : new Error(String(error));
  const eventId = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  const event = {
    event_id: eventId,
    platform: "javascript",
    level: "error",
    environment: __DEV__ ? "development" : "production",
    tags: { app: "mobile", os: Platform.OS, where },
    exception: { values: [{ type: known.name, value: scrub(known.message).slice(0, 500) }] },
    extra: { stack: scrub(known.stack ?? "").slice(0, 4000) },
  };
  const body = [{ event_id: eventId }, { type: "event" }, event].map((part) => JSON.stringify(part)).join("\n");
  // Reporting must never cause a second error.
  fetch(url, { method: "POST", headers: { "Content-Type": "application/x-sentry-envelope" }, body }).catch(() => {});
}

type Handler = (error: unknown, isFatal?: boolean) => void;
interface ErrorUtilsLike {
  getGlobalHandler: () => Handler;
  setGlobalHandler: (handler: Handler) => void;
}

/** Call once at start. Keeps React Native's own handler, which still runs after the report. */
export function installCrashReporting(): void {
  const utils = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
  if (DSN === "" || utils === undefined) return;
  const previous = utils.getGlobalHandler();
  utils.setGlobalHandler((error, isFatal) => {
    reportCrash(error, "global");
    previous(error, isFatal);
  });
}
