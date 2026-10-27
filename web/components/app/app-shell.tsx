"use client";

import { ChevronsRight, TrendingUp, TriangleAlert, Zap } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { CSSProperties, ReactNode } from "react";
import { AccountMenu } from "@/components/app/account-menu";
import { BottomTabs } from "@/components/app/bottom-tabs";
import { APP_LINKS } from "@/lib/app-links";
import type { AuthUser } from "@/lib/api/types";
import { BRAND } from "@/lib/brand";
import { upgradeLabel } from "@/lib/plan-cta";
import { cn } from "@/lib/utils";

/**
 * page   a normal page that scrolls
 * home   fills the screen and never scrolls (the home screen)
 * tabs   fills the screen, bottom tabs, the content scrolls inside itself
 */
export type ShellLayout = "page" | "home" | "tabs";

/**
 * One small chip for credits, instead of a pill, a banner and a menu line all asking for money.
 * Paid plans see what is left (amber when low, red when empty); Free sees the upgrade pill.
 * Either one opens the Plans page.
 */
function CreditsChip({ user }: { user: AuthUser }) {
  const credits = user.credits;
  if (credits === null) {
    const label = upgradeLabel(user);
    if (label === null) return null;
    return (
      <Link
        href={APP_LINKS.plans}
        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-upgrade px-3 text-xs font-medium whitespace-nowrap text-white transition-opacity outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <TrendingUp aria-hidden="true" className="size-4" />
        {label}
      </Link>
    );
  }
  const Icon = credits.level === "ok" ? Zap : TriangleAlert;
  return (
    <Link
      href={APP_LINKS.plans}
      aria-label={`${credits.remaining.toLocaleString("en-US")} credits left. Open plans`}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring",
        credits.level === "ok" && "text-foreground hover:bg-accent",
        credits.level === "low" && "border-warning text-warning",
        credits.level === "exhausted" && "border-destructive text-destructive",
      )}
    >
      <Icon aria-hidden="true" className="size-3.5" />
      {credits.remaining.toLocaleString("en-US")} credits
    </Link>
  );
}

/**
 * The frame every signed-in screen sits in: logo on the left, the credits chip and the avatar menu
 * on the right. No chip on the Plans page itself (it is already there).
 */
export function AppShell({ user, children, layout = "page" }: { user: AuthUser; children: ReactNode; layout?: ShellLayout }) {
  const pathname = usePathname();
  const fixed = layout !== "page";

  return (
    <div className={cn("mx-auto flex w-full max-w-[480px] flex-col px-4", fixed ? "h-dvh" : "min-h-dvh")}>
      <header className="flex h-14 shrink-0 items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[17px] font-semibold tracking-tight">
          <ChevronsRight aria-hidden="true" className="size-6 text-brand" />
          {BRAND.name}
        </div>

        <div className="flex items-center gap-2">
          {pathname !== APP_LINKS.plans && <CreditsChip user={user} />}
          <AccountMenu user={user} />
        </div>
      </header>

      <main
        className={cn(
          "flex-1",
          layout === "page" && "py-4",
          layout === "home" && "min-h-0 overflow-hidden pb-3",
          layout === "tabs" && "min-h-0 overflow-y-auto py-3",
        )}
      >
        {children}
      </main>
      {fixed && <BottomTabs />}
    </div>
  );
}

/** The palette the old app used on Account and the admin screens (frontend/constants/colors.ts). */
const OLD_PALETTE = {
  "--background": "#080A0F",
  "--foreground": "#F4F7FF",
  "--card": "#11151D",
  "--card-foreground": "#F4F7FF",
  "--popover": "#11151D",
  "--popover-foreground": "#F4F7FF",
  "--primary": "#6EE7F9",
  "--primary-foreground": "#071016",
  "--secondary": "#19212B",
  "--secondary-foreground": "#D6E3F0",
  "--muted": "#151A23",
  "--muted-foreground": "#8794A6",
  "--accent": "#1E2633",
  "--accent-foreground": "#DDFBFF",
  "--destructive": "#FF7184",
  "--border": "#26313F",
  "--input": "#26313F",
} as CSSProperties;

/**
 * The frame for Account and the admin screens: no logo row, no upgrade pill, no avatar, and the old
 * app's colours. These pages carry their own back arrow and title, so a second header on top would
 * only push content down.
 */
export function PlainShell({ children, tabs = false }: { children: ReactNode; tabs?: boolean }) {
  return (
    <div style={OLD_PALETTE} className={cn("bg-background text-foreground", tabs ? "h-dvh" : "min-h-dvh")}>
      <div className={cn("mx-auto flex w-full max-w-[480px] flex-col px-4", tabs ? "h-full" : "min-h-dvh")}>
        <main className={cn("flex-1 pt-3 pb-4", tabs && "min-h-0 overflow-y-auto")}>{children}</main>
        {tabs && <BottomTabs />}
      </div>
    </div>
  );
}
