"use client";

import { FolderOpen, Sparkles, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MainMenu } from "@/components/app/main-menu";
import type { AuthUser } from "@/lib/api/types";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/", label: "Create", Icon: Sparkles, isActive: (path: string) => path === "/" },
  { href: "/projects", label: "Projects", Icon: FolderOpen, isActive: (path: string) => path.startsWith("/project") },
  { href: "/account", label: "Account", Icon: User, isActive: (path: string) => path.startsWith("/account") },
] as const;

/**
 * The three main places of the app, always at the bottom of the main screens. It replaces the
 * loose "My projects" link on the home screen.
 */
export function BottomTabs({ user }: { user?: AuthUser }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="-mx-4 flex shrink-0 md:hidden border-t bg-background px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]"
    >
      {TABS.map(({ href, label, Icon, isActive }) => {
        const active = isActive(pathname);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex flex-1 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[11px] outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active ? "font-semibold text-foreground" : "text-muted-foreground",
            )}
          >
            <Icon aria-hidden="true" className="size-5" />
            {label}
          </Link>
        );
      })}
      {user !== undefined && <MainMenu user={user} variant="bottom" />}
    </nav>
  );
}

/** The same three places as a row of links in the header, on laptops and desktops (md and wider). */
export function TopNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
      {TABS.map(({ href, label, Icon, isActive }) => {
        const active = isActive(pathname);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-2 rounded-lg px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active ? "bg-accent font-semibold text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
            )}
          >
            <Icon aria-hidden="true" className="size-4" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
