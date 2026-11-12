import * as Sentry from "@sentry/nextjs";

/**
 * Next.js runs register() once when the server starts. It switches on server-side error reporting
 * (see sentry.server.config.ts). The site has no middleware and no edge code, so only the Node.js
 * runtime is set up.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  }
}

/** Next.js calls this for errors thrown while the server renders a page. Does nothing when Sentry is off. */
export const onRequestError = Sentry.captureRequestError;
