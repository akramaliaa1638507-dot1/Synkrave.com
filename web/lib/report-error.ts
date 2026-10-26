import * as Sentry from "@sentry/browser";

/**
 * Sends one caught error to Sentry. Does nothing when Sentry is off (no NEXT_PUBLIC_SENTRY_DSN),
 * and never throws: reporting must not break the screen that is already showing a problem.
 * `where` says which screen caught it; `digest` is Next.js's id for a server-side render error.
 */
export function reportError(error: unknown, where: string, digest?: string): void {
  try {
    Sentry.captureException(error, { tags: digest === undefined ? { where } : { where, digest } });
  } catch {
    // Ignore.
  }
}
