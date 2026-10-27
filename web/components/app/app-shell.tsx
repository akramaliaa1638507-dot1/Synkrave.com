"use client";

import { ChevronsRight, TrendingUp } from "lucide-react";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { AccountMenu } from "@/components/app/account-menu";
import { APP_LINKS } from "@/lib/app-links";
import type { AuthUser } from "@/lib/api/types";
import { BRAND } from "@/lib/brand";
import { upgradeLabel } from "@/lib/plan-cta";

/**
 * The frame every signed-in screen sits in: logo on the left, the upgrade pill and the avatar menu
 * on the right. No BETA tag and no chat icon (help is in the avatar menu).
 */
export function AppShell({ user, children }: { user: AuthUser; children: ReactNode }) {
  const label = upgradeLabel(user);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col px-4">
      <header className="flex h-14 shrink-0 items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[17px] font-semibold tracking-tight">
          <ChevronsRight aria-hidden="true" className="size-6 text-brand" />
          {BRAND.name}
        </div>

        <div className="flex items-center gap-2">
          {label !== null && (
            <Link
              href={APP_LINKS.plans}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-upgrade px-3 text-xs font-medium whitespace-nowrap text-white transition-opacity outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <TrendingUp aria-hidden="true" className="size-4" />
              {label}
            </Link>
          )}
          <AccountMenu user={user} />
        </div>
      </header>

      <main className="flex-1 py-4">{children}</main>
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
export function PlainShell({ children }: { children: ReactNode }) {
  return (
    <div style={OLD_PALETTE} className="min-h-dvh bg-background text-foreground">
      <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col px-4">
        <main className="flex-1 pt-3 pb-4">{children}</main>
      </div>
    </div>
  );
}
