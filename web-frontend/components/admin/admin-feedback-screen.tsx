"use client";

import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { AdminHeader, Badge, FilterChips } from "@/components/admin/admin-parts";
import { Button } from "@/components/ui/button";
import { useAdminFeedback, useSetFeedbackStatus } from "@/hooks/use-admin";
import type { AdminFeedbackRow, FeedbackStatus } from "@/lib/api/admin";
import { describeApiError } from "@/lib/api/describe-error";
import { cn } from "@/lib/utils";

type Filter = "all" | FeedbackStatus;

const FILTERS: { key: Filter; label: string }[] = [
  { key: "new", label: "new" },
  { key: "reviewed", label: "reviewed" },
  { key: "archived", label: "archived" },
  { key: "all", label: "all" },
];

const STATUSES: FeedbackStatus[] = ["new", "reviewed", "archived"];

const ACTION_LABEL: Record<FeedbackStatus, string> = {
  new: "Mark as new",
  reviewed: "Mark reviewed",
  archived: "Archive",
};

function ratingClass(rating: number): string {
  if (rating >= 4) return "border-brand text-brand";
  if (rating === 3) return "border-border text-muted-foreground";
  return "border-destructive text-destructive";
}

function FeedbackCard({
  row,
  busy,
  onChange,
}: {
  row: AdminFeedbackRow;
  busy: boolean;
  onChange: (status: FeedbackStatus) => void;
}) {
  return (
    <li className="flex flex-col gap-1.5 rounded-xl border bg-card p-3">
      <div className="flex flex-wrap gap-1.5">
        <Badge label={`${row.rating}/5`} className={ratingClass(row.rating)} />
        <Badge label={row.tierAtSubmission} className="border-border text-muted-foreground" />
        <Badge label={row.status} className={row.status === "new" ? "border-brand text-brand" : "border-border text-muted-foreground"} />
      </div>
      <p className="mt-1 truncate text-sm font-semibold">{row.userEmail ?? "Account deleted"}</p>
      <p className={cn("text-sm leading-5 break-words", row.comment === null && "text-muted-foreground")}>
        {row.comment ?? "No comment."}
      </p>
      <p className="text-xs text-muted-foreground">{new Date(row.createdAt).toLocaleString()}</p>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {STATUSES.filter((status) => status !== row.status).map((status) => (
          <Button key={status} variant="outline" size="sm" disabled={busy} onClick={() => onChange(status)}>
            {ACTION_LABEL[status]}
          </Button>
        ))}
      </div>
    </li>
  );
}

/**
 * Admin feedback inbox, ported from mobile-app/app/admin/feedback.tsx: what people sent from the
 * Account page, newest first, 25 per page. Filter by status (starts on "new") and move each
 * message between new, reviewed and archived. Each status change is saved in the audit log by the
 * server. The sender's email is empty when the sender has since deleted their account.
 */
export function AdminFeedbackScreen({ userId }: { userId: string }) {
  const [filter, setFilter] = useState<Filter>("new");
  const feedback = useAdminFeedback(userId, filter === "all" ? null : filter);
  const setStatus = useSetFeedbackStatus(userId);

  const rows = feedback.data?.pages.flatMap((page) => page.feedback) ?? [];

  return (
    <div className="flex flex-col gap-3 pb-10">
      <AdminHeader
        title="Admin: Feedback"
        backHref="/admin"
        backLabel="Back to users"
        onRefresh={() => void feedback.refetch()}
        refreshing={feedback.isFetching}
      />

      <FilterChips options={FILTERS} value={filter} onChange={setFilter} />

      {feedback.isPending && (
        <div className="flex justify-center py-8" aria-busy="true">
          <LoaderCircle aria-hidden="true" className="size-6 animate-spin text-brand" />
        </div>
      )}

      {feedback.isError && feedback.data === undefined && (
        <p role="status" className="py-8 text-center text-sm text-destructive">
          Couldn&apos;t load feedback. {describeApiError(feedback.error)}
        </p>
      )}

      {feedback.data !== undefined && (
        <>
          {rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No feedback here yet.</p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {rows.map((row) => (
                <FeedbackCard
                  key={row.id}
                  row={row}
                  busy={setStatus.isPending && setStatus.variables?.id === row.id}
                  onChange={(status) => setStatus.mutate({ id: row.id, status })}
                />
              ))}
            </ul>
          )}
          {feedback.hasNextPage && (
            <Button variant="outline" onClick={() => void feedback.fetchNextPage()} disabled={feedback.isFetchingNextPage} className="h-11">
              {feedback.isFetchingNextPage && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
              Load more
            </Button>
          )}
          {feedback.isFetchNextPageError && (
            <p role="status" className="text-sm text-destructive">
              Couldn&apos;t load more. {describeApiError(feedback.error)}
            </p>
          )}
        </>
      )}

      {setStatus.isError && (
        <p role="status" className="text-sm text-destructive">
          Couldn&apos;t save. {describeApiError(setStatus.error)}
        </p>
      )}
    </div>
  );
}
