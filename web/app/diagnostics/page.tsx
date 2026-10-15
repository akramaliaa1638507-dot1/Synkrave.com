import type { Metadata } from "next";
import { DiagnosticsClient } from "./diagnostics-client";

/**
 * TEMPORARY test harness for Phase 2 (rewrite, cookie sign-in, proxy hops, long generation).
 * Not a product screen. Delete the whole web/app/diagnostics folder before cutover (Phase 8).
 */
export const metadata: Metadata = {
  title: "Diagnostics",
  robots: { index: false, follow: false },
};

export default function DiagnosticsPage() {
  return <DiagnosticsClient />;
}
