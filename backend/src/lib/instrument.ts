import * as Sentry from "@sentry/node";

/**
 * Error reporting (Sentry). Imported FIRST in src/app.ts so it is initialised before anything
 * else loads.
 *
 * It does nothing unless SENTRY_DSN is set, so local development, tests and previews without
 * the variable behave exactly as before. When it is set:
 *   - sendDefaultPii is off, and beforeSend also strips cookies, authorization headers, request
 *     bodies and query strings, so no password, token, prompt or email can leave through an event.
 *   - only server errors (status 500 and up) are reported, from the error handler in lib/http.ts.
 *   - each event carries the request id (tag request_id), the same id the client sees in the
 *     X-Request-Id header and in the error body, so a user report can be matched to an event.
 *
 * Optional environment variables:
 *   SENTRY_DSN                     enables reporting
 *   SENTRY_TRACES_SAMPLE_RATE      0 to 1, default 0 (performance tracing off)
 */

const dsn = process.env.SENTRY_DSN?.trim();
let enabled = false;

if (dsn) {
  const rate = Number(process.env.SENTRY_TRACES_SAMPLE_RATE);
  Sentry.init({
    dsn,
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "development",
    release: process.env.VERCEL_GIT_COMMIT_SHA,
    sendDefaultPii: false,
    tracesSampleRate: Number.isFinite(rate) && rate >= 0 && rate <= 1 ? rate : 0,
    beforeSend(event) {
      if (event.request) {
        delete event.request.cookies;
        delete event.request.data;
        delete event.request.query_string;
        if (event.request.headers) {
          for (const name of Object.keys(event.request.headers)) {
            if (/^(authorization|cookie|set-cookie)$/i.test(name)) {
              delete event.request.headers[name];
            }
          }
        }
      }
      return event;
    },
  });
  enabled = true;
}

export function isSentryEnabled(): boolean {
  return enabled;
}

export interface ServerErrorContext {
  requestId: string | undefined;
  method: string;
  path: string;
  status: number;
}

/**
 * Reports one server error and waits briefly for it to be delivered. A serverless function can
 * be frozen as soon as the response is sent, so the flush must finish first. Never throws.
 */
export async function captureServerError(error: unknown, context: ServerErrorContext): Promise<void> {
  if (!enabled) return;
  try {
    Sentry.withScope((scope) => {
      if (context.requestId !== undefined) scope.setTag("request_id", context.requestId);
      scope.setTag("http_status", String(context.status));
      scope.setContext("request", { method: context.method, path: context.path });
      Sentry.captureException(error);
    });
    await Sentry.flush(2000);
  } catch {
    // Reporting must never break a response.
  }
}
