import { ChevronRight, CircleAlert, TriangleAlert } from "lucide-react";
import Link from "next/link";
import type { Credits } from "@/lib/api/types";
import { APP_LINKS } from "@/lib/app-links";
import { cn } from "@/lib/utils";

/**
 * Credit notice for paid plans, ported from mobile-app/components/LowCreditsBanner.tsx. Drawn only
 * when the server says the wallet is low (10% or less of the monthly allowance left) or empty, and
 * never on Free (credits is null there). The level comes from the server (user.credits.level), and
 * the session refreshes in the background, so this appears and disappears by itself. Tapping it
 * opens the plans page.
 */
export function LowCreditsBanner({ credits }: { credits: Credits | null }) {
  if (credits === null || credits.level === "ok") return null;

  const exhausted = credits.level === "exhausted";
  const title = exhausted ? "You're out of credits" : "Your credits are running low";
  const body = exhausted
    ? "Upgrade your plan to keep generating and editing."
    : `${credits.remaining.toLocaleString("en-US")} of ${credits.allotment.toLocaleString("en-US")} monthly credits left. Upgrade before they run out.`;

  return (
    <Link
      href={APP_LINKS.plans}
      aria-label={`${title}. ${body}`}
      className={cn(
        "flex items-center gap-3 rounded-2xl border border-l-[3px] bg-card px-4 py-3.5 outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring",
        exhausted ? "border-l-destructive" : "border-l-warning",
      )}
    >
      {exhausted ? (
        <CircleAlert aria-hidden="true" className="size-5 shrink-0 text-destructive" />
      ) : (
        <TriangleAlert aria-hidden="true" className="size-5 shrink-0 text-warning" />
      )}
      <span className="flex-1">
        <span className="block text-sm font-bold">{title}</span>
        <span className="block text-[13px] leading-[18px] text-muted-foreground">{body}</span>
      </span>
      <ChevronRight aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground" />
    </Link>
  );
}
