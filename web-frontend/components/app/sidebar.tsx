"use client";

import { ChevronsUpDown, CreditCard, FolderOpen, Languages, LifeBuoy, LogOut, Plus, User, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { DropdownMenu } from "radix-ui";
import { useRef, useState } from "react";
import { BrandMark } from "@/components/app/brand-mark";
import { allowanceText } from "@/components/app/main-menu";
import { UserAvatar } from "@/components/app/user-avatar";
import { HelperChat } from "@/components/helper/helper-chat";
import { VoiceLanguageDialog } from "@/components/home/voice-language-dialog";
import { useLogout } from "@/hooks/use-auth-actions";
import type { AuthUser } from "@/lib/api/types";
import { APP_LINKS } from "@/lib/app-links";
import { upgradeLabel } from "@/lib/plan-cta";
import { useVoiceStore } from "@/lib/stores/voice-store";
import { voiceLanguageLabel } from "@/lib/voice-languages";
import { cn } from "@/lib/utils";

const ROW_CLASS =
  "flex min-h-10 w-full items-center gap-3 rounded-lg px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";
const MENU_ITEM_CLASS =
  "flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-sm outline-none data-[highlighted]:bg-accent";

function NavLink({ href, label, Icon, active }: { href: string; label: string; Icon: LucideIcon; active: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        ROW_CLASS,
        active ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
      )}
    >
      <Icon aria-hidden="true" className="size-[18px]" />
      {label}
    </Link>
  );
}

/**
 * Paid plans: a bar with what is left (amber when low, red when empty). Free: the run allowance
 * and the upgrade words. Either one opens the Plans page.
 */
function CreditsCard({ user }: { user: AuthUser }) {
  const credits = user.credits;
  const label = upgradeLabel(user);
  const showLabel = label !== null && (credits === null || credits.level !== "ok");
  const percent = credits !== null && credits.allotment > 0 ? Math.min(100, Math.max(0, (credits.remaining / credits.allotment) * 100)) : 0;
  const level = credits?.level ?? "ok";

  return (
    <Link
      href={APP_LINKS.plans}
      className="mb-2 block rounded-xl border p-3 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex items-center justify-between gap-2">
        <span>{credits === null ? "Free plan" : "Credits"}</span>
        <span className="text-xs text-muted-foreground">{user.plan.name}</span>
      </span>
      {credits !== null && (
        <span aria-hidden="true" className="mt-2 block h-1 overflow-hidden rounded-full bg-border">
          <span
            className={cn(
              "block h-full rounded-full",
              level === "ok" && "bg-foreground",
              level === "low" && "bg-warning",
              level === "exhausted" && "bg-destructive",
            )}
            style={{ width: `${percent}%` }}
          />
        </span>
      )}
      <span
        className={cn(
          "mt-2 block text-xs",
          level === "low" ? "text-warning" : level === "exhausted" ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {allowanceText(user)}
      </span>
      {showLabel && <span className="mt-1 block text-xs font-medium text-foreground">{label}</span>}
    </Link>
  );
}

/**
 * The left sidebar for laptops and desktops (lg and wider). Logo, New, Projects, Plans and Help at
 * the top; the credits card and the user row at the bottom. The user row opens a menu with
 * Account, Voice language, Admin panel (admins only) and Log out. Phones and tablets keep the
 * header, bottom tabs and the slide-in menu, so this is hidden below lg.
 */
export function Sidebar({ user }: { user: AuthUser }) {
  const pathname = usePathname();
  const [helpOpen, setHelpOpen] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);
  const voiceLanguage = useVoiceStore((state) => state.language);
  const setVoiceLanguage = useVoiceStore((state) => state.setLanguage);
  // Set when Voice language is chosen so the closing menu does not pull focus back over the window that opens.
  const dialogRequested = useRef(false);
  const logout = useLogout();
  const logoutLabel = logout.isPending ? "Logging out…" : logout.isError ? "Couldn't log out. Try again" : "Log out";

  return (
    <>
      <aside aria-label="Sidebar" className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r bg-background p-3 lg:flex">
        <div className="flex h-12 shrink-0 items-center px-3">
          <BrandMark />
        </div>

        <nav aria-label="Main" className="mt-2 flex flex-col gap-1">
          <NavLink href="/" label="New" Icon={Plus} active={pathname === "/"} />
          <NavLink href="/projects" label="Projects" Icon={FolderOpen} active={pathname.startsWith("/project")} />
          <NavLink href={APP_LINKS.plans} label="Plans" Icon={CreditCard} active={pathname.startsWith(APP_LINKS.plans)} />
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            className={cn(ROW_CLASS, "text-muted-foreground hover:bg-accent/60 hover:text-foreground")}
          >
            <LifeBuoy aria-hidden="true" className="size-[18px]" />
            Help
          </button>
        </nav>

        <div className="mt-auto">
          <CreditsCard user={user} />

          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                aria-label="Open account menu"
                className="flex w-full items-center gap-3 rounded-lg p-2 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent"
              >
                <UserAvatar user={user} className="size-8" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{user.displayName ?? user.email}</span>
                  <span className="block truncate text-xs text-muted-foreground">{user.plan.name}</span>
                </span>
                <ChevronsUpDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              </button>
            </DropdownMenu.Trigger>

            <DropdownMenu.Portal>
              <DropdownMenu.Content
                side="top"
                align="start"
                sideOffset={8}
                onCloseAutoFocus={(event) => {
                  if (dialogRequested.current) {
                    event.preventDefault();
                    dialogRequested.current = false;
                  }
                }}
                className="z-50 w-[216px] rounded-xl border bg-popover p-1 text-popover-foreground outline-none"
              >
                <DropdownMenu.Item asChild>
                  <Link href="/account" className={MENU_ITEM_CLASS}>
                    <User aria-hidden="true" className="size-[18px] text-muted-foreground" />
                    Account
                  </Link>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className={MENU_ITEM_CLASS}
                  onSelect={() => {
                    dialogRequested.current = true;
                    setLanguageOpen(true);
                  }}
                >
                  <Languages aria-hidden="true" className="size-[18px] text-muted-foreground" />
                  <span className="flex-1">Voice language</span>
                  <span className="max-w-[45%] truncate text-xs text-muted-foreground">{voiceLanguageLabel(voiceLanguage)}</span>
                </DropdownMenu.Item>
                {user.role === "admin" && (
                  <DropdownMenu.Item asChild>
                    <Link href={APP_LINKS.admin} className={MENU_ITEM_CLASS}>
                      <Users aria-hidden="true" className="size-[18px] text-muted-foreground" />
                      Admin panel
                    </Link>
                  </DropdownMenu.Item>
                )}
                <DropdownMenu.Separator className="my-1 h-px bg-border" />
                <DropdownMenu.Item
                  className={cn(MENU_ITEM_CLASS, logout.isError && "text-destructive")}
                  onSelect={(event) => {
                    // The menu stays open while the request runs so a failure can be seen. On success
                    // this whole screen is replaced by the sign-in screen.
                    event.preventDefault();
                    if (!logout.isPending) logout.mutate();
                  }}
                >
                  <LogOut aria-hidden="true" className="size-[18px] text-muted-foreground" />
                  {logoutLabel}
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </aside>

      <HelperChat open={helpOpen} onClose={() => setHelpOpen(false)} userId={user.id} />
      <VoiceLanguageDialog
        open={languageOpen}
        value={voiceLanguage}
        onSelect={(value) => {
          setVoiceLanguage(value);
          setLanguageOpen(false);
        }}
        onClose={() => setLanguageOpen(false)}
      />
    </>
  );
}
