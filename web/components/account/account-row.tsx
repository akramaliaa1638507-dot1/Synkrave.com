import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const ROW_CLASS =
  "flex min-h-12 w-full items-center gap-3 rounded-lg px-2 text-left text-[14.5px] font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring";

interface AccountRowProps {
  /** Pass the icon as an element, for example <LogOut aria-hidden="true" className="size-[17px]" />. */
  icon: ReactNode;
  label: string;
  sublabel?: string;
  /** A link row. Opens in the same tab (a path inside this app moves without a page reload). Without href the row is a button. */
  href?: string;
  onClick?: () => void;
  tone?: "default" | "warning";
  disabled?: boolean;
}

/** One line of the Account list: icon, label, optional small text under it. */
export function AccountRow({ icon, label, sublabel, href, onClick, tone = "default", disabled = false }: AccountRowProps) {
  const body = (
    <>
      <span className={cn("shrink-0", tone === "warning" ? "text-destructive" : "text-muted-foreground")}>{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={tone === "warning" ? "text-destructive" : undefined}>{label}</span>
        {sublabel !== undefined && <span className="text-xs font-normal text-muted-foreground">{sublabel}</span>}
      </span>
    </>
  );

  if (href !== undefined) {
    // A path inside this app uses Link, so the chat and other in-memory state survive the move.
    if (href.startsWith("/")) {
      return (
        <Link href={href} className={ROW_CLASS}>
          {body}
        </Link>
      );
    }
    return (
      <a href={href} className={ROW_CLASS}>
        {body}
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={cn(ROW_CLASS, "disabled:opacity-60")}>
      {body}
    </button>
  );
}
