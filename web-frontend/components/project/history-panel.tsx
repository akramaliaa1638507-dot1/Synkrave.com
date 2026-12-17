"use client";

import { LoaderCircle } from "lucide-react";
import { useProjectEdits } from "@/hooks/use-project-edit";
import { describeApiError } from "@/lib/api/describe-error";

function whenText(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** Every chat edit made to this project, newest first: what was asked, what changed, which version it reached. */
export function HistoryPanel({ userId, projectId }: { userId: string; projectId: string }) {
  const edits = useProjectEdits(userId, projectId, true);

  if (edits.isPending) {
    return (
      <div className="flex justify-center py-6" aria-busy="true">
        <LoaderCircle aria-hidden="true" className="size-6 animate-spin text-brand" />
      </div>
    );
  }
  if (edits.isError) {
    return <p className="text-sm text-destructive">Couldn&apos;t load the history. {describeApiError(edits.error)}</p>;
  }
  if (edits.data.length === 0) {
    return (
      <p className="rounded-xl border p-4 text-sm text-muted-foreground">
        No chat edits yet. Ask for a change below and it will show up here.
      </p>
    );
  }

  const newestFirst = [...edits.data].reverse();
  return (
    <ul className="flex flex-col gap-2">
      {newestFirst.map((edit) => {
        const meta = [edit.revision === null ? "" : `v${edit.revision}`, whenText(edit.createdAt)]
          .filter((part) => part !== "")
          .join(" · ");
        return (
          <li key={edit.id} className="rounded-xl border p-3">
            <p className="text-sm font-medium break-words">{edit.instruction}</p>
            {edit.summary !== null && edit.summary !== "" && (
              <p className="mt-1 text-[13px] leading-5 break-words text-muted-foreground">{edit.summary}</p>
            )}
            {meta !== "" && <p className="mt-1.5 text-xs text-brand">{meta}</p>}
          </li>
        );
      })}
    </ul>
  );
}
