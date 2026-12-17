"use client";

import { ArrowLeft, RefreshCw } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const ICON_HIT =
  "relative flex size-5 shrink-0 items-center justify-center outline-none after:absolute after:-inset-2 focus-visible:ring-2 focus-visible:ring-ring";

/** A plain 20px header icon that links to another admin screen (no box around it). */
export function HeaderIconLink({ href, label, children }: { href: string; label: string; children: ReactNode }) {
  return (
    <Link href={href} aria-label={label} className={ICON_HIT}>
      {children}
    </Link>
  );
}

/** The plain refresh icon at the right of every admin header (no box around it). */
export function RefreshButton({ onClick, refreshing }: { onClick: () => void; refreshing: boolean }) {
  return (
    <button
      type="button"
      aria-label="Refresh"
      onClick={onClick}
      disabled={refreshing}
      className={cn(ICON_HIT, "text-muted-foreground disabled:opacity-60")}
    >
      <RefreshCw aria-hidden="true" className={cn("size-5", refreshing && "animate-spin")} />
    </button>
  );
}

/**
 * Back arrow, title, then the action icons, the same layout as the old app: title 17px semibold,
 * icons 20px with 18px between them. Shared by every admin screen.
 */
export function AdminHeader({
  title,
  backHref,
  backLabel,
  onRefresh,
  refreshing,
  actions,
}: {
  title: string;
  backHref: string;
  backLabel: string;
  onRefresh: () => void;
  refreshing: boolean;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-0.5 flex items-center justify-between gap-2">
      <Link
        href={backHref}
        aria-label={backLabel}
        className="relative flex shrink-0 items-center outline-none after:absolute after:-inset-3 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowLeft aria-hidden="true" className="size-[22px]" />
      </Link>
      <h1 className="min-w-0 truncate text-[17px] font-semibold">{title}</h1>
      <div className="flex shrink-0 items-center gap-[18px]">
        {actions}
        <RefreshButton onClick={onRefresh} refreshing={refreshing} />
      </div>
    </div>
  );
}

export function Badge({ label, className }: { label: string; className: string }) {
  return <span className={cn("rounded-full border px-2 py-0.5 text-[11px]", className)}>{label}</span>;
}

/** A row of round filter buttons. The chosen one is filled. */
export function FilterChips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Filter">
      {options.map((option) => {
        const selected = option.key === value;
        return (
          <button
            key={option.key}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.key)}
            className={cn(
              "h-9 rounded-full border px-3.5 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selected ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
