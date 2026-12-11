"use client";

import { LoaderCircle } from "lucide-react";
import { AdminHeader } from "@/components/admin/admin-parts";
import { Button } from "@/components/ui/button";
import { useAdminFailures } from "@/hooks/use-admin";
import { describeApiError } from "@/lib/api/describe-error";
import type { AdminFailure } from "@/lib/api/admin";

/** A plain-words hint for the most common causes. The raw detail is always shown below it. */
function hintFor(detail: string | null): string | null {
  if (detail === null) return null;
  const text = detail.toLowerCase();
  if (text.includes("credit balance")) return "The AI provider account is out of credits. Top it up in the provider's billing page.";
  if (text.includes("upstream 401") || text.includes("authentication")) return "The AI provider rejected the API key.";
  if (text.includes("upstream 429") || text.includes("rate_limit")) return "The AI provider is rate-limiting requests.";
  if (text.includes("upstream 404") || text.includes("not_found")) return "The model name may be wrong or not available to this account.";
  if (text.includes("upstream 529") || text.includes("overloaded")) return "The AI provider is overloaded. Try again later.";
  return null;
}

function FailureCard({ failure }: { failure: AdminFailure }) {
  const hint = hintFor(failure.errorDetail);
  return (
    <li className="flex flex-col gap-1.5 rounded-[14px] border bg-card p-3.5">
      <p className="text-xs text-muted-foreground">{new Date(failure.createdAt).toLocaleString()}</p>
      <p className="text-[13px]">
        {failure.userEmail ?? "deleted account"} ({failure.tier})
      </p>
      <p className="text-xs text-muted-foreground">
        {failure.model ?? "no model"} · {failure.templateId ?? "custom prompt"} · {failure.runCost} run(s)
      </p>
      {hint !== null && <p className="text-[13px] font-semibold text-brand">{hint}</p>}
      <p className="text-xs leading-[17px] break-words text-destructive select-text">{failure.errorDetail ?? "No detail saved"}</p>
    </li>
  );
}

/**
 * Admin "Failed runs", ported from mobile-app/app/admin/failures.tsx: newest failed generations
 * first, each with the real reason the server saved. Runs that failed before that was saved show
 * "No detail saved".
 */
export function AdminFailuresScreen({ userId }: { userId: string }) {
  const failures = useAdminFailures(userId);
  const rows = failures.data?.pages.flatMap((page) => page.failures) ?? [];
  const counts = failures.data?.pages[0]?.counts;

  return (
    <div className="flex flex-col gap-3 pb-10">
      <AdminHeader
        title="Admin: Failed runs"
        backHref="/admin"
        backLabel="Back to users"
        onRefresh={() => void failures.refetch()}
        refreshing={failures.isFetching}
      />

      {failures.isPending && (
        <div className="flex justify-center py-8" aria-busy="true">
          <LoaderCircle aria-hidden="true" className="size-6 animate-spin text-brand" />
        </div>
      )}

      {failures.isError && failures.data === undefined && (
        <p role="status" className="py-8 text-center text-sm text-destructive">
          Couldn&apos;t load failures. {describeApiError(failures.error)}
        </p>
      )}

      {failures.data !== undefined && (
        <>
          {counts !== undefined && (
            <p className="text-[13px] text-muted-foreground">
              Failed in the last 24 hours: {counts.last24h}. Last 7 days: {counts.last7d}.
            </p>
          )}
          {rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No failed runs.</p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {rows.map((failure) => (
                <FailureCard key={failure.id} failure={failure} />
              ))}
            </ul>
          )}
          {failures.hasNextPage && (
            <Button variant="outline" onClick={() => void failures.fetchNextPage()} disabled={failures.isFetchingNextPage} className="h-11">
              {failures.isFetchingNextPage && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
              Load more
            </Button>
          )}
          {failures.isFetchNextPageError && (
            <p role="status" className="text-sm text-destructive">
              Couldn&apos;t load more. {describeApiError(failures.error)}
            </p>
          )}
        </>
      )}
    </div>
  );
}
