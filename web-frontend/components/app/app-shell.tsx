"use client";

import { TrendingUp, TriangleAlert, Zap } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { BottomTabs, TopNav } from "@/components/app/bottom-tabs";
import { BrandMark } from "@/components/app/brand-mark";
import { MainMenu } from "@/components/app/main-menu";
import { Sidebar } from "@/components/app/sidebar";
import { useKeyboardHeight } from "@/hooks/use-keyboard-height";
import { APP_LINKS } from "@/lib/app-links";
import type { AuthUser } from "@/lib/api/types";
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
        Upgrade
      </Link>
    );
  }
  const Icon = credits.level === "ok" ? Zap : TriangleAlert;
  const count = credits.remaining.toLocaleString("en-US");
  const text = credits.level === "ok" ? `${count} credits` : `${count} left`;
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
      {text}
    </Link>
  );
}

/**
 * The frame every signed-in screen sits in: logo, name and BETA on the left, the credits chip and
 * the three-line menu button on the right (Help lives in that menu). From lg up the header is
 * replaced by the left Sidebar. The account is also in the
 * bottom tabs, so there is no avatar here. No chip on the Plans page itself (it is already there).
 */
export function AppShell({ user, children, layout = "page" }: { user: AuthUser; children: ReactNode; layout?: ShellLayout }) {
  const pathname = usePathname();
  const fixed = layout !== "page";
  // While the phone keyboard is open, the screens that fill the display take the height that is left
  // above it and the bottom tabs go away, so the prompt box and the Generate button stay in view.
  const keyboardHeight = useKeyboardHeight();
  const keyboardOpen = fixed && keyboardHeight > 0;

  return (
    <div className="lg:pl-60">
      <Sidebar user={user} />
      <div
        style={keyboardOpen ? { height: keyboardHeight } : undefined}
        className={cn(
          "mx-auto flex w-full max-w-[480px] flex-col px-4 md:max-w-3xl md:px-6",
          fixed ? (keyboardOpen ? "md:h-auto md:min-h-dvh" : "h-dvh md:h-auto md:min-h-dvh") : "min-h-dvh",
        )}
      >
        <header className="flex h-14 shrink-0 items-center gap-2 md:h-16 lg:hidden">
          <BrandMark />
          {fixed && (
            <div className="ml-4">
              <TopNav />
            </div>
          )}

          <div className="ml-auto flex shrink-0 items-center gap-2">
            {pathname !== APP_LINKS.plans && <CreditsChip user={user} />}
            <div className={fixed ? "hidden md:block" : undefined}>
              <MainMenu user={user} />
            </div>
          </div>
        </header>

        <main
          className={cn(
            "flex-1",
            layout === "page" && "py-4 md:py-8",
            layout === "home" && "min-h-0 overflow-hidden pb-3 md:overflow-visible md:py-8",
            layout === "tabs" && "min-h-0 overflow-y-auto py-3 md:overflow-visible md:py-8",
          )}
        >
          {children}
        </main>
        {fixed && !keyboardOpen && <BottomTabs user={user} />}
      </div>
    </div>
  );
}

/**
 * The frame for Account and the admin screens: no logo row, no upgrade pill, no avatar, and the same pure black as every other screen. These pages carry their own back arrow and title, so a second header on top would
 * only push content down.
 */
export function PlainShell({ children, tabs = false, user }: { children: ReactNode; tabs?: boolean; user?: AuthUser }) {
  const withSidebar = user !== undefined;
  return (
    <div className={cn("bg-background text-foreground", tabs ? "h-dvh md:h-auto md:min-h-dvh" : "min-h-dvh", withSidebar && "lg:pl-60")}>
      {withSidebar && <Sidebar user={user} />}
      <div
        className={cn(
          "mx-auto flex w-full max-w-[480px] flex-col px-4 md:max-w-2xl md:px-6",
          tabs ? "h-full md:h-auto md:min-h-dvh" : "min-h-dvh",
        )}
      >
        {tabs && (
          <header className={cn("hidden h-16 shrink-0 items-center md:flex", withSidebar && "lg:hidden")}>
            <TopNav />
          </header>
        )}
        <main
          className={cn("flex-1 md:pt-3 md:pb-10", tabs ? "pt-1 pb-2" : "pt-3 pb-4", tabs && "min-h-0 overflow-y-auto md:overflow-visible")}
        >
          {children}
        </main>
        {tabs && <BottomTabs user={user} />}
      </div>
    </div>
  );
}
