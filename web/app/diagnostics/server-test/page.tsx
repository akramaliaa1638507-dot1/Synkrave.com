import type { Metadata } from "next";
import type { ReactNode } from "react";

/**
 * TEMPORARY. Throws while the server renders, to check that server-side errors reach Sentry.
 * Deleted together with web/app/diagnostics. force-dynamic keeps the build from rendering it.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Server error test",
  robots: { index: false, follow: false },
};

export default function ServerErrorTestPage(): ReactNode {
  throw new Error("Sentry server test error from /diagnostics/server-test (safe to ignore)");
}
