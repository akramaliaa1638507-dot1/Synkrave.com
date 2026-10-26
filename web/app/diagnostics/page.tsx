import type { Metadata } from "next";
import { DiagnosticsClient } from "./diagnostics-client";
import { SentryTest } from "./sentry-test";

/**
 * TEMPORARY test harness for Phase 2 (rewrite, cookie sign-in, proxy hops, long generation) and Sentry.
 * Not a product screen. Delete the whole web/app/diagnostics folder before the site is opened to customers.
 */
export const metadata: Metadata = {
  title: "Diagnostics",
  robots: { index: false, follow: false },
};

export default function DiagnosticsPage() {
  return (
    <>
      <DiagnosticsClient />
      <div className="mx-auto max-w-xl p-4 pb-16 pt-0">
        <SentryTest />
      </div>
    </>
  );
}
