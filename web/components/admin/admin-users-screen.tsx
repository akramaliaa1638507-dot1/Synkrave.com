"use client";

import { ArrowLeft, ChartColumn, List, LoaderCircle, MessageSquare, Search, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { RefreshButton } from "@/components/admin/admin-parts";
import { Button } from "@/components/ui/button";
import { useAdminUsers } from "@/hooks/use-admin";
import { useDebounced } from "@/hooks/use-debounced";
import { describeApiError } from "@/lib/api/describe-error";
import type { AdminUserRow } from "@/lib/api/admin";
import { cn } from "@/lib/utils";

const ICON_BTN =
  "flex size-8 shrink-0 items-center justify-center rounded-md outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring";

const HEADER_LINKS = [
  { href: "/admin/stats", label: "Usage stats", Icon: ChartColumn },
  { href: "/admin/failures", label: "Failed generations", Icon: TriangleAlert },
  { href: "/admin/feedback", label: "Feedback inbox", Icon: MessageSquare },
  { href: "/admin/audit", label: "Audit log", Icon: List },
];

function formatDate(value: string | null): string {
  return value === null ? "never" : new Date(value).toLocaleDateString();
}

function Badge({ label, className }: { label: string; className: string }) {
  return <span className={cn("rounded-full border px-2 py-0.5 text-[11px]", className)}>{label}</span>;
}

function UserRow({ user }: { user: AdminUserRow }) {
  return (
    <li>
      <Link
        href={`/admin/user?id=${encodeURIComponent(user.id)}`}
        className="flex flex-col gap-1 rounded-xl border bg-card p-3 outline-none hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <p className="truncate text-sm font-semibold">{user.email}</p>
        <p className="truncate text-xs text-muted-foreground">
          {user.displayName !== null && user.displayName !== "" ? `${user.displayName} · ` : ""}
          joined {formatDate(user.createdAt)} · last login {formatDate(user.lastLoginAt)}
        </p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <Badge label={user.tier} className="border-brand text-brand" />
          {user.role === "admin" && <Badge label="admin" className="border-warning text-warning" />}
          {user.disabledAt !== null && <Badge label="disabled" className="border-destructive text-destructive" />}
        </div>
      </Link>
    </li>
  );
}

/**
 * Admin users list, ported from frontend/app/admin/index.tsx: search by email or name, newest
 * first, 25 per page. Each row opens /admin/user?id=<uuid> (plan, access, role, credits).
 */
export function AdminUsersScreen({ userId }: { userId: string }) {
  const [input, setInput] = useState("");
  const search = useDebounced(input.trim(), 300);
  const users = useAdminUsers(userId, search);

  const rows = users.data?.pages.flatMap((page) => page.users) ?? [];
  const total = users.data?.pages[0]?.total ?? 0;

  return (
    <div className="flex flex-col gap-3 pb-10">
      <div className="flex items-center gap-2">
        <Link
          href="/account"
          aria-label="Back to account"
          className="flex size-10 shrink-0 items-center justify-center rounded-md outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft aria-hidden="true" className="size-[22px]" />
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-lg font-bold tracking-tight">Admin: Users</h1>
        <div className="flex shrink-0 items-center gap-0.5">
          {HEADER_LINKS.map(({ href, label, Icon }) => (
            <Link key={href} href={href} aria-label={label} className={ICON_BTN}>
              <Icon aria-hidden="true" className="size-5" />
            </Link>
          ))}
          <RefreshButton onClick={() => void users.refetch()} refreshing={users.isFetching} />
        </div>
      </div>

      <div className="flex min-h-11 items-center gap-2 rounded-xl border bg-card px-3 focus-within:border-ring">
        <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Search by email or name"
          aria-label="Search users by email or name"
          autoCapitalize="none"
          autoCorrect="off"
          className="min-w-0 flex-1 bg-transparent py-2 text-base outline-none placeholder:text-muted-foreground/60"
        />
        {input !== "" && (
          <button type="button" aria-label="Clear search" onClick={() => setInput("")} className="rounded p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <X aria-hidden="true" className="size-4 text-muted-foreground" />
          </button>
        )}
      </div>

      {users.isPending && (
        <div className="flex justify-center py-8" aria-busy="true">
          <LoaderCircle aria-hidden="true" className="size-6 animate-spin text-brand" />
        </div>
      )}

      {users.isError && users.data === undefined && (
        <p role="status" className="py-8 text-center text-sm text-destructive">
          Couldn&apos;t load users. {describeApiError(users.error)}
        </p>
      )}

      {users.data !== undefined && (
        <>
          <p className="text-xs text-muted-foreground">
            {total} {total === 1 ? "user" : "users"}
            {search !== "" ? ` matching "${search}"` : ""}
          </p>
          {rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No users found.</p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {rows.map((user) => (
                <UserRow key={user.id} user={user} />
              ))}
            </ul>
          )}
          {users.hasNextPage && (
            <Button variant="outline" onClick={() => void users.fetchNextPage()} disabled={users.isFetchingNextPage} className="h-11">
              {users.isFetchingNextPage && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
              Load more
            </Button>
          )}
          {users.isFetchNextPageError && (
            <p role="status" className="text-sm text-destructive">
              Couldn&apos;t load more. {describeApiError(users.error)}
            </p>
          )}
        </>
      )}
    </div>
  );
}
