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
  throw new Error("Sentry test crash 2 (readable location check, safe to ignore)");
}

export function SentryTest() {
  const [sent, setSent] = useState<string | null>(null);
  const [crash, setCrash] = useState(false);
  const [backend, setBackend] = useState<string | null>(null);

  async function testBackend(): Promise<void> {
    setBackend("Working...");
    try {
      const response = await fetch("/api/admin/sentry-test", { credentials: "same-origin", cache: "no-store" });
      const text = await response.text();
      let id = "none";
      try {
        const body = JSON.parse(text) as { error?: { id?: string } };
        id = body.error?.id ?? "none";
      } catch {
        id = "not JSON";
      }
      setBackend("HTTP " + String(response.status) + ", request id " + id);
    } catch {
      setBackend("Could not reach the server.");
    }
  }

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
            reportError(new Error("Sentry test error 2 (readable location check, safe to ignore)"), "diagnostics/sentry-test");
            setSent(new Date().toLocaleTimeString());
          }}
        >
          Send test error
        </Button>
        <Button variant="outline" onClick={() => setCrash(true)}>
          Crash this page
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            window.location.href = "/diagnostics/server-test";
          }}
        >
          Server error
        </Button>
        <Button variant="outline" onClick={() => void testBackend()}>
          Backend error
        </Button>
      </div>
      {sent !== null ? <p className="text-sm">Sent at {sent}. Check Sentry Issues within a minute.</p> : null}
      {backend !== null ? <p className="text-sm">Backend: {backend}</p> : null}
      <p className="text-xs text-muted-foreground">
        Pass: the project synkrave-web in Sentry shows the new issue, and its stack trace names real files
        (for example sentry-test.tsx) instead of chunk files. &quot;Server error&quot; opens a page that fails on the server;
        it needs Try again or the Back button afterwards, and should create a server issue. &quot;Backend error&quot; (admin sign-in needed) should show HTTP 500 and create an issue in the synkrave-backend Sentry project. &quot;Crash this page&quot; shows the site&apos;s error
        screen; use Try again to come back. If DSN says NO, the variable was not there when the site was built:
        check it is set for Production, then redeploy.
      </p>
    </section>
  );
}
