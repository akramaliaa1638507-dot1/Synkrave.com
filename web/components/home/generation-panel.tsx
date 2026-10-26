"use client";

import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { GenerationState } from "@/hooks/use-generation";
import { CATEGORY_COPY } from "@/lib/category-copy";

/**
 * What the person sees while a generation runs and after it ends. The full blueprint view (the old
 * outputWorkspace) is a later step: a finished run only says it is ready.
 */
export function GenerationPanel({ state, onDismiss }: { state: GenerationState; onDismiss: () => void }) {
  if (state.phase === "idle") return null;

  return (
    <div role="status" aria-live="polite" className="rounded-xl border bg-card p-4">
      {(state.phase === "starting" || state.phase === "running") && (
        <div className="flex items-start gap-3">
          <LoaderCircle aria-hidden="true" className="mt-0.5 size-5 shrink-0 animate-spin text-brand" />
          <div>
            <p className="text-sm font-semibold">
              {state.phase === "starting" ? "Starting your blueprint" : "Building your blueprint"}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Keep this page open. If it fails, your credit or free run is returned.
            </p>
          </div>
        </div>
      )}

      {state.phase === "failed" && (
        <div className="flex flex-col gap-3">
          <div className="flex items-start gap-3">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-destructive" />
            <p className="text-sm">{state.message}</p>
          </div>
          <Button variant="outline" onClick={onDismiss}>
            Dismiss
          </Button>
        </div>
      )}

      {state.phase === "completed" && (
        <div className="flex flex-col gap-3">
          <div className="flex items-start gap-3">
            <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-brand" />
            <div>
              <p className="text-sm font-semibold">Your blueprint is ready</p>
              {state.kind !== null && (
                <p className="mt-1 text-sm text-muted-foreground">{CATEGORY_COPY[state.kind].tab} blueprint</p>
              )}
              {!state.usable && (
                <p className="mt-1 text-sm text-warning">It came back incomplete. Try generating again.</p>
              )}
              <p className="mt-1 text-sm text-muted-foreground">The full view of the blueprint is built in a later step.</p>
            </div>
          </div>
          <Button variant="outline" onClick={onDismiss}>
            Start another
          </Button>
        </div>
      )}
    </div>
  );
}
