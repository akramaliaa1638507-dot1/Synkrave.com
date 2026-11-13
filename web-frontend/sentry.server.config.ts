import * as Sentry from "@sentry/nextjs";

/**
 * Server-side error reporting (pages rendered on the server). Same rules as the browser setup in
 * instrumentation-client.ts: off unless NEXT_PUBLIC_SENTRY_DSN is set, no personal data, no tracing,
 * no cookies or request headers, and query strings cut from every address.
 * The same DSN is used on purpose: both come from the one synkrave-web Sentry project.
 */

function stripQuery(value: string): string {
  const cut = value.search(/[?#]/);
  return cut === -1 ? value : value.slice(0, cut);
}

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
    release: process.env.VERCEL_GIT_COMMIT_SHA,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    beforeBreadcrumb(breadcrumb) {
      if (breadcrumb.category === "console") return null;
      const data = breadcrumb.data;
      if (data !== undefined && typeof data["url"] === "string") data["url"] = stripQuery(data["url"]);
      return breadcrumb;
    },
    beforeSend(event) {
      const request = event.request;
      if (request !== undefined) {
        if (typeof request.url === "string") request.url = stripQuery(request.url);
        delete request.cookies;
        delete request.headers;
        delete request.query_string;
        delete request.data;
      }
      return event;
    },
  });
}
