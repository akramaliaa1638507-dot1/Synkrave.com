"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { BRAND } from "@/lib/brand";
import { reportError } from "@/lib/report-error";

/**
 * Shown when a page crashes while it is drawing. The layout (Providers) is still alive here, so
 * "Try again" redraws just this page. The error is reported to Sentry when that is switched on.
 */
export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportError(error, "app/error", error.digest);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-xl font-bold">Something went wrong</h1>
      <p className="text-sm leading-5 text-muted-foreground">
        This page hit an unexpected problem. Try again. If it keeps happening, email {BRAND.supportEmail}.
      </p>
      {error.digest !== undefined && <p className="text-xs text-muted-foreground">Reference: {error.digest}</p>}
      <Button onClick={reset} className="h-11 px-6">
        Try again
      </Button>
    </main>
  );
}
