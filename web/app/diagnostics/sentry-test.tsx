"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { reportError } from "@/lib/report-error";

/**
 * TEMPORARY Sentry check for the diagnostics page. Deleted together with web/app/diagnostics.
 *
 * Button 1 sends one caught test error straight to Sentry.
 * Button 2 throws while rendering, so the real error screen (app/error.tsx) shows and reports it,
 * which is the same path a real crash takes.
 */

const SECTION = "space-y-3 rounded-lg border p-4";

/** True when the DSN was present when this site was built. The value itself is never shown. */
const DSN_IN_BUILD = (process.env.NEXT_PUBLIC_SENTRY_DSN ?? "").trim() !== "";

function Crash(): null {
  throw new Error("Sentry test crash from /diagnostics (safe to ignore)");
}

export function SentryTest() {
  const [sent, setSent] = useState<string | null>(null);
  const [crash, setCrash] = useState(false);

  if (crash) return <Crash />;

  return (
    <section className={SECTION}>
      <h2 className="font-medium">Test 7: Sentry</h2>
      <p className="text-sm">
        DSN in this build: <strong>{DSN_IN_BUILD ? "yes" : "NO (reporting is off)"}</strong>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() => {
            reportError(new Error("Sentry test error from /diagnostics (safe to ignore)"), "diagnostics/sentry-test");
            setSent(new Date().toLocaleTimeString());
          }}
        >
          Send test error
        </Button>
        <Button variant="outline" onClick={() => setCrash(true)}>
          Crash this page
        </Button>
      </div>
      {sent !== null ? <p className="text-sm">Sent at {sent}. Check Sentry Issues within a minute.</p> : null}
      <p className="text-xs text-muted-foreground">
        Pass: the project synkrave-web in Sentry shows the new issue. &quot;Crash this page&quot; shows the site&apos;s error
        screen; use Try again to come back. If DSN says NO, the variable was not there when the site was built:
        check it is set for Production, then redeploy.
      </p>
    </section>
  );
}
