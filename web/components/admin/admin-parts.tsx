"use client";

import { ArrowLeft, RefreshCw } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** The plain refresh icon at the right of every admin header (no box around it). */
export function RefreshButton({ onClick, refreshing }: { onClick: () => void; refreshing: boolean }) {
  return (
    <button
      type="button"
      aria-label="Refresh"
      onClick={onClick}
      disabled={refreshing}
      className="flex size-10 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
    >
      <RefreshCw aria-hidden="true" className={cn("size-5", refreshing && "animate-spin")} />
    </button>
  );
}

/** Back arrow, title and a refresh button. Shared by the admin screens. */
export function AdminHeader({
  title,
  backHref,
  backLabel,
  onRefresh,
  refreshing,
}: {
  title: string;
  backHref: string;
  backLabel: string;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <Link
        href={backHref}
        aria-label={backLabel}
        className="flex size-10 shrink-0 items-center justify-center rounded-md outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowLeft aria-hidden="true" className="size-[22px]" />
      </Link>
      <h1 className="min-w-0 flex-1 truncate text-xl font-bold tracking-tight">{title}</h1>
      <RefreshButton onClick={onRefresh} refreshing={refreshing} />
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
