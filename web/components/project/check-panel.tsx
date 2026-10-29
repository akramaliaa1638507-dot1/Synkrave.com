"use client";

import type { UseQueryResult } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, LoaderCircle, Sparkles, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isTransient } from "@/lib/api/client";
import { describeApiError } from "@/lib/api/describe-error";
import type { ProjectCheck } from "@/lib/api/project-check";

function countText(amount: number, word: string): string {
  return `${amount.toLocaleString("en-US")} ${word}${amount === 1 ? "" : "s"}`;
}

/**
 * The Check tab: the server's free health check of the saved blueprint, errors first, then
 * warnings. Under the list, "Fix with AI" asks the server for a preview of a fix (the screen opens
 * the Changes tab for it). The older local schema check lives on the Details tab.
 */
export function CheckPanel({
  check,
  supported,
  onFix,
  fixBlockedReason,
}: {
  check: UseQueryResult<ProjectCheck>;
  /** False for projects in the older format, which the server cannot check. */
  supported: boolean;
  onFix: () => void;
  /** Why Fix with AI can't be pressed right now. Null when it can. */
  fixBlockedReason: string | null;
}) {
  if (!supported) {
    return <p className="rounded-xl border p-4 text-sm text-muted-foreground">Projects in the older format can&apos;t be checked.</p>;
  }

  const data = check.data;
  if (data === undefined) {
    if (check.isError) {
      return (
        <div className="flex flex-col gap-3 rounded-xl border p-4">
          <p role="status" className="text-sm text-destructive">
            Couldn&apos;t check the project. {describeApiError(check.error)}
          </p>
          {isTransient(check.error) && (
            <Button variant="outline" size="sm" className="self-start" onClick={() => void check.refetch()} disabled={check.isFetching}>
              Try again
            </Button>
          )}
        </div>
      );
    }
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground" aria-busy="true">
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        Checking
      </p>
    );
  }

  const summary = `${countText(data.errors, "error")}, ${countText(data.warnings, "warning")}`;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium">{summary}</p>
        <span className="shrink-0 text-xs text-muted-foreground">Checked v{data.revision}</span>
      </div>

      {data.total === 0 ? (
        <p className="flex items-center gap-2 rounded-xl border p-4 text-sm">
          <CircleCheck aria-hidden="true" className="size-[18px] shrink-0 text-success" />
          No problems found. Nothing to fix.
        </p>
      ) : (
        <>
          <ul className="flex flex-col gap-2">
            {data.issues.map((issue) => (
              <li key={issue.id} className="flex items-start gap-2.5 rounded-xl border p-3 text-[13px] leading-5">
                {issue.severity === "error" ? (
                  <CircleAlert role="img" aria-label="Error" className="mt-0.5 size-4 shrink-0 text-destructive" />
                ) : (
                  <TriangleAlert role="img" aria-label="Warning" className="mt-0.5 size-4 shrink-0 text-warning" />
                )}
                <span className="break-words">{issue.message}</span>
              </li>
            ))}
          </ul>
          {data.truncated && (
            <p className="text-xs text-muted-foreground">
              Showing the first {data.issues.length.toLocaleString("en-US")} of {data.total.toLocaleString("en-US")} problems.
            </p>
          )}

          <div className="flex flex-col gap-2">
            <Button className="self-start" onClick={onFix} disabled={fixBlockedReason !== null}>
              <Sparkles aria-hidden="true" className="size-4" />
              Fix with AI
            </Button>
            {fixBlockedReason !== null && (
              <p role="status" className="text-xs text-warning">
                {fixBlockedReason}
              </p>
            )}
            <p className="text-xs leading-5 text-muted-foreground">
              Works on up to 8 problems, most serious first. You see a preview and the price before anything is saved.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
