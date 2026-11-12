"use client";

import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { GenerationState } from "@/hooks/use-generation";
import { CATEGORY_COPY } from "@/lib/category-copy";

/**
 * What the person sees while a generation runs and after it ends. A usable blueprint is saved as a
 * project and the home screen then opens its page (hooks/use-generation.ts), so the "ready" card
 * only stays on screen when the blueprint came back incomplete or when saving it failed.
 */
export function GenerationPanel({
  state,
  onDismiss,
  onRetrySave,
}: {
  state: GenerationState;
  onDismiss: () => void;
  onRetrySave: () => void;
}) {
  if (state.phase === "idle") return null;

  return (
    <div role="status" aria-live="polite" className="shrink-0 rounded-xl border bg-card p-4">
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

      {state.phase === "saving" && (
        <div className="flex items-start gap-3">
          <LoaderCircle aria-hidden="true" className="mt-0.5 size-5 shrink-0 animate-spin text-brand" />
          <div>
            <p className="text-sm font-semibold">Your blueprint is ready</p>
            <p className="mt-1 text-sm text-muted-foreground">Opening your project</p>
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
              {state.usable && state.projectId === null && (
                <p className="mt-1 text-sm text-warning">
                  It could not be saved as a project yet. Your credit is not charged again.
                </p>
              )}
            </div>
          </div>
          <div className="flex gap-2">
            {state.usable && state.projectId === null && (
              <Button className="flex-1" onClick={onRetrySave}>
                Try saving again
              </Button>
            )}
            <Button variant="outline" className="flex-1" onClick={onDismiss}>
              {state.usable ? "Dismiss" : "Start another"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
