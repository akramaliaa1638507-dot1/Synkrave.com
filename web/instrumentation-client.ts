import * as Sentry from "@sentry/browser";

/**
 * Browser error reporting (Sentry). Next.js runs this file in the browser before the app starts.
 *
 * It does nothing unless NEXT_PUBLIC_SENTRY_DSN is set at build time, so local work, CI and
 * previews without the variable behave exactly as before. Use a DSN from its own "synkrave-web"
 * Sentry project, not the backend's (that DSN belongs to the server project, which stays quiet and
 * readable this way). A browser DSN is public by nature: anyone can read it in the page.
 *
 * What is kept out on purpose, because this app handles prompts, emails and account data:
 *   - no personal data by default (sendDefaultPii off, no user set), no session replay, no tracing
 *   - no console, click or typing breadcrumbs
 *   - query strings and fragments are cut from every address (admin search words, ids)
 *   - cookies and request headers are removed from events
 * Only uncaught errors and the two error screens (app/error.tsx, app/global-error.tsx) report.
 * Expected API failures (wrong password, 4xx) are shown in the screen and never reported here.
 *
 * Optional: NEXT_PUBLIC_VERCEL_ENV and NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA are set by Vercel when
 * "Automatically expose System Environment Variables" is on (the default) and tag each event.
 */

function stripQuery(value: string): string {
  const cut = value.search(/[?#]/);
  return cut === -1 ? value : value.slice(0, cut);
}

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV,
    release: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    ignoreErrors: ["ResizeObserver loop limit exceeded", "ResizeObserver loop completed with undelivered notifications."],
    denyUrls: [/^chrome-extension:\/\//i, /^moz-extension:\/\//i, /^safari-(web-)?extension:\/\//i],
    beforeBreadcrumb(breadcrumb) {
      if (breadcrumb.category === "console" || breadcrumb.category === "ui.click" || breadcrumb.category === "ui.input") {
        return null;
      }
      const data = breadcrumb.data;
      if (data !== undefined) {
        for (const key of ["url", "from", "to"]) {
          const value = data[key];
          if (typeof value === "string") data[key] = stripQuery(value);
        }
      }
      return breadcrumb;
    },
    beforeSend(event) {
      const request = event.request;
      if (request !== undefined) {
        if (typeof request.url === "string") request.url = stripQuery(request.url);
        delete request.cookies;
        delete request.headers;
        delete request.query_string;
      }
      return event;
    },
  });
}
