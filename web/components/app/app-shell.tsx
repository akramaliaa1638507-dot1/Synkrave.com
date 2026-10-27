"use client";

import { ChevronsRight, TrendingUp } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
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

/**
 * The frame for Account and the admin screens: no logo row, no upgrade pill, no avatar. These pages
 * carry their own back arrow and title, so a second header on top would only push content down.
 */
export function PlainShell({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col px-4">
      <main className="flex-1 pt-4 pb-4">{children}</main>
    </div>
  );
}
