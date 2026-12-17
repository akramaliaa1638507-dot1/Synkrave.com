"use client";

import { LoaderCircle, Search, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AdminHeader, Badge, FilterChips } from "@/components/admin/admin-parts";
import { Button } from "@/components/ui/button";
import { useAdminAudit } from "@/hooks/use-admin";
import { useDebounced } from "@/hooks/use-debounced";
import type { AdminAuditAction, AdminAuditEntry } from "@/lib/api/admin";
import { describeApiError } from "@/lib/api/describe-error";

type Filter = "all" | AdminAuditAction;

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "user.update", label: "Accounts" },
  { key: "credits.grant", label: "Credits" },
  { key: "feedback.status", label: "Feedback" },
];

const ACTION_LABEL: Record<string, string> = {
  "user.update": "Account change",
  "credits.grant": "Credits granted",
  "feedback.status": "Feedback status",
};

function formatValue(value: unknown): string {
  if (value === undefined || value === null) return "none";
  if (typeof value === "boolean") return value ? "yes" : "no";
  return String(value);
}

/** One readable line for what changed, built from the before and after snapshots. */
function describeChange(entry: AdminAuditEntry): string {
  const before = entry.beforeState ?? {};
  const after = entry.afterState ?? {};

  if (entry.action === "credits.grant") {
    return `+${formatValue(after["granted"])} credits (balance ${formatValue(before["creditBalance"])} → ${formatValue(after["creditBalance"])})`;
  }

  const parts: string[] = [];
  for (const key of Object.keys(after)) {
    if (key === "feedbackId") continue;
    parts.push(`${key}: ${formatValue(before[key])} → ${formatValue(after[key])}`);
  }
  return parts.join(", ");
}

function AuditCard({ entry }: { entry: AdminAuditEntry }) {
  const change = describeChange(entry);
  return (
    <li className="flex flex-col gap-1.5 rounded-xl border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <Badge label={ACTION_LABEL[entry.action] ?? entry.action} className="border-brand text-brand" />
        <span className="text-xs text-muted-foreground">{new Date(entry.createdAt).toLocaleString()}</span>
      </div>
      <p className="text-[13px] break-words">
        <span className="text-muted-foreground">By </span>
        {entry.actorEmail}
      </p>
      {entry.targetEmail !== null && entry.targetEmail !== "" && (
        <p className="text-[13px] break-words">
          <span className="text-muted-foreground">On </span>
          {entry.targetUserId !== null ? (
            <Link href={`/admin/user?id=${encodeURIComponent(entry.targetUserId)}`} className="underline underline-offset-2">
              {entry.targetEmail}
            </Link>
          ) : (
            <>{entry.targetEmail} (account deleted)</>
          )}
        </p>
      )}
      {change !== "" && <p className="text-[13px] font-medium break-words">{change}</p>}
      {entry.reason !== null && entry.reason !== "" && <p className="text-xs break-words text-muted-foreground">Reason: {entry.reason}</p>}
    </li>
  );
}

/**
 * Admin audit log, ported from mobile-app/app/admin/audit.tsx: every change an admin made, newest
 * first, 25 per page. Search by the admin's email, the affected user's email or the reason text,
 * and filter by kind of action. Emails are snapshots saved with each entry, so entries stay
 * searchable after an account is deleted. The affected user opens from the "On" line.
 */
export function AdminAuditScreen({ userId }: { userId: string }) {
  const [input, setInput] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const search = useDebounced(input.trim(), 300);
  const audit = useAdminAudit(userId, search, filter === "all" ? null : filter);

  const entries = audit.data?.pages.flatMap((page) => page.entries) ?? [];
  const total = audit.data?.pages[0]?.total ?? 0;

  return (
    <div className="flex flex-col gap-3 pb-10">
      <AdminHeader
        title="Admin: Audit log"
        backHref="/admin"
        backLabel="Back to users"
        onRefresh={() => void audit.refetch()}
        refreshing={audit.isFetching}
      />

      <div className="flex min-h-11 items-center gap-2 rounded-xl border bg-card px-3 focus-within:border-ring">
        <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Search email or reason"
          aria-label="Search the audit log by email or reason"
          autoCapitalize="none"
          autoCorrect="off"
          className="min-w-0 flex-1 bg-transparent py-2 text-base outline-none placeholder:text-muted-foreground/60"
        />
        {input !== "" && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => setInput("")}
            className="rounded p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X aria-hidden="true" className="size-4 text-muted-foreground" />
          </button>
        )}
      </div>

      <FilterChips options={FILTERS} value={filter} onChange={setFilter} />

      {audit.isPending && (
        <div className="flex justify-center py-8" aria-busy="true">
          <LoaderCircle aria-hidden="true" className="size-6 animate-spin text-brand" />
        </div>
      )}

      {audit.isError && audit.data === undefined && (
        <p role="status" className="py-8 text-center text-sm text-destructive">
          Couldn&apos;t load the audit log. {describeApiError(audit.error)}
        </p>
      )}

      {audit.data !== undefined && (
        <>
          <p className="text-xs text-muted-foreground">
            {total} {total === 1 ? "entry" : "entries"}
            {search !== "" ? ` matching "${search}"` : ""}
          </p>
          {entries.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No entries found.</p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {entries.map((entry) => (
                <AuditCard key={entry.id} entry={entry} />
              ))}
            </ul>
          )}
          {audit.hasNextPage && (
            <Button variant="outline" onClick={() => void audit.fetchNextPage()} disabled={audit.isFetchingNextPage} className="h-11">
              {audit.isFetchingNextPage && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
              Load more
            </Button>
          )}
          {audit.isFetchNextPageError && (
            <p role="status" className="text-sm text-destructive">
              Couldn&apos;t load more. {describeApiError(audit.error)}
            </p>
          )}
        </>
      )}
    </div>
  );
}
