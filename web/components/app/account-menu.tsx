"use client";

import { LifeBuoy, LogOut, User } from "lucide-react";
import Link from "next/link";
import { DropdownMenu } from "radix-ui";
import { useRef, useState } from "react";
import { HelperChat } from "@/components/helper/helper-chat";
import { UserAvatar } from "@/components/app/user-avatar";
import { useLogout } from "@/hooks/use-auth-actions";
import type { AuthUser } from "@/lib/api/types";
import { cn } from "@/lib/utils";

const ITEM_CLASS =
  "flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2.5 text-sm outline-none select-none data-[highlighted]:bg-accent";

/** "5 of 1,200 credits", or the free plan's run allowance. Empty if neither applies. */
function allowanceText(user: AuthUser): string {
  if (user.credits !== null) {
    return `${user.credits.remaining.toLocaleString("en-US")} of ${user.credits.allotment.toLocaleString("en-US")} credits`;
  }
  const { kind, runs } = user.plan.limit;
  if (kind === "lifetime") return `${runs} free ${runs === 1 ? "run" : "runs"}`;
  return "";
}

/**
 * The avatar in the header and the small menu it opens: who is signed in, the plan and what is
 * left, then Account, Help (opens the helper chat) and Log out. Everything else (Terms, Privacy, Delete account...) lives
 * on the Account page (app/account).
 */
export function AccountMenu({ user }: { user: AuthUser }) {
  const logout = useLogout();
  const [helpOpen, setHelpOpen] = useState(false);
  // Set when Help is chosen so the closing menu does not pull focus back over the chat window.
  const helpRequested = useRef(false);
  const level = user.credits?.level ?? "ok";
  const paid = user.tier !== "free";

  const logoutLabel = logout.isPending
    ? "Logging out…"
    : logout.isError
      ? "Couldn't log out. Try again"
      : "Log out";

  return (
    <>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            aria-label="Open account menu"
            className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <UserAvatar user={user} />
          </button>
        </DropdownMenu.Trigger>

        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={8}
            onCloseAutoFocus={(event) => {
              if (helpRequested.current) {
                event.preventDefault();
                helpRequested.current = false;
              }
            }}
            className="z-50 w-64 rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-lg data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
          >
            <DropdownMenu.Label className="mb-1 border-b px-2.5 pt-2 pb-3">
              <span className="block truncate text-sm font-medium">{user.email}</span>
              <span className="mt-1.5 flex items-center justify-between gap-2">
                <span
                  className={cn(
                    "rounded-full border px-2 py-0.5 text-[11px] font-medium tracking-wide uppercase",
                    paid ? "border-warning text-warning" : "border-border text-muted-foreground",
                  )}
                >
                  {user.plan.name}
                </span>
                <span
                  className={cn(
                    "text-xs",
                    level === "low" && "text-warning",
                    level === "exhausted" && "text-destructive",
                    level === "ok" && "text-muted-foreground",
                  )}
                >
                  {allowanceText(user)}
                </span>
              </span>
            </DropdownMenu.Label>

            <DropdownMenu.Item asChild>
              <Link href="/account" className={ITEM_CLASS}>
                <User aria-hidden="true" className="size-[18px] text-muted-foreground" />
                Account
              </Link>
            </DropdownMenu.Item>

            <DropdownMenu.Item
              className={ITEM_CLASS}
              onSelect={() => {
                helpRequested.current = true;
                setHelpOpen(true);
              }}
            >
              <LifeBuoy aria-hidden="true" className="size-[18px] text-muted-foreground" />
              Help
            </DropdownMenu.Item>

            <DropdownMenu.Separator className="my-1 h-px bg-border" />

            <DropdownMenu.Item
              className={cn(ITEM_CLASS, logout.isError && "text-destructive")}
              onSelect={(event) => {
                // Keep the menu open while the request runs so a failure can be seen. On success the
                // person is signed out and this whole screen is replaced by the sign-in screen.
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
      <HelperChat open={helpOpen} onClose={() => setHelpOpen(false)} userId={user.id} />
    </>
  );
}
