"use client";

import {
  ChevronRight,
  Monitor,
  CreditCard,
  Cpu,
  Globe,
  KeyRound,
  Languages,
  LifeBuoy,
  LoaderCircle,
  Layers,
  Menu,
  Plus,
  Repeat,
  Smartphone,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { Dialog } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import { HelperChat } from "@/components/helper/helper-chat";
import { VoiceLanguageDialog } from "@/components/home/voice-language-dialog";
import { UserAvatar } from "@/components/app/user-avatar";
import { useSwipeClose } from "@/hooks/use-swipe-close";
import { useProjects } from "@/hooks/use-projects";
import type { AuthUser } from "@/lib/api/types";
import type { ProjectSummary } from "@/lib/api/projects";
import { APP_LINKS } from "@/lib/app-links";
import { useVoiceStore } from "@/lib/stores/voice-store";
import { voiceLanguageLabel } from "@/lib/voice-languages";
import { cn } from "@/lib/utils";

const ROW_CLASS =
  "flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-[15px] outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring";

/** "5 of 1,200 credits", or the free plan's run allowance. Empty if neither applies. */
export function allowanceText(user: AuthUser): string {
  if (user.credits !== null) {
    return `${user.credits.remaining.toLocaleString("en-US")} of ${user.credits.allotment.toLocaleString("en-US")} credits`;
  }
  const { kind, runs } = user.plan.limit;
  if (kind === "lifetime") return `${runs} free ${runs === 1 ? "run" : "runs"}`;
  return "";
}

function KindIcon({ kind }: { kind: ProjectSummary["kind"] }) {
  const className = "size-4 shrink-0 text-muted-foreground";
  switch (kind) {
    case "automation":
      return <Repeat aria-hidden="true" className={className} />;
    case "agent":
      return <Cpu aria-hidden="true" className={className} />;
    case "app":
      return <Smartphone aria-hidden="true" className={className} />;
    case "website_app":
      return <Layers aria-hidden="true" className={className} />;
    case "web_platform":
      return <Monitor aria-hidden="true" className={className} />;
    default:
      return <Globe aria-hidden="true" className={className} />;
  }
}

/**
 * The three-line button at the top right of the header and the menu it opens from the right:
 * the account card first (photo, email, plan, what is left), then project search, recent projects,
 * and at the bottom Plans, Help (opens the helper chat), Admin panel (admins only) and Log out.
 * Create, Projects and Account stay in the bottom tabs, so they are not repeated here.
 */
export function MainMenu({ user, variant = "header" }: { user: AuthUser; variant?: "header" | "bottom" }) {
  const [open, setOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);
  const voiceLanguage = useVoiceStore((state) => state.language);
  const setVoiceLanguage = useVoiceStore((state) => state.setLanguage);
  // Set when Help or Voice language is chosen so the closing menu does not pull focus back over the window that opens.
  const helpRequested = useRef(false);
  const level = user.credits?.level ?? "ok";
  const close = () => setOpen(false);
  const swipe = useSwipeClose("right", close);
  // Set when a menu link is followed: the link replaces the menu's history entry, so don't step back.
  const navigating = useRef(false);

  // The phone's Back button closes the menu instead of leaving the page: the open menu owns one history entry.
  useEffect(() => {
    if (!open) return;
    navigating.current = false;
    window.history.pushState({ ...window.history.state, synkraveMenu: true }, "");
    const onPopState = () => setOpen(false);
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      if (!navigating.current && window.history.state?.synkraveMenu) window.history.back();
    };
  }, [open]);

  const follow = () => {
    navigating.current = true;
    close();
  };

  return (
    <>
      <Dialog.Root
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
        }}
      >
        <Dialog.Trigger asChild>
          {variant === "bottom" ? (
            <button
              type="button"
              aria-label="Open menu"
              className="flex flex-1 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[11px] text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Menu aria-hidden="true" className="size-5" />
              Menu
            </button>
          ) : (
            <button
              type="button"
              aria-label="Open menu"
              className="flex size-9 shrink-0 items-center justify-center rounded-full border outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Menu aria-hidden="true" className="size-[18px]" />
            </button>
          )}
        </Dialog.Trigger>

        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
          <Dialog.Content
            {...swipe}
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              if (helpRequested.current) {
                event.preventDefault();
                helpRequested.current = false;
              }
            }}
            className="fixed inset-y-0 right-0 z-50 flex w-[85%] max-w-[360px] flex-col overflow-y-auto border-l bg-background p-4 outline-none data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:animate-in data-[state=open]:slide-in-from-right"
          >
            <Dialog.Title className="sr-only">Menu</Dialog.Title>

            {/* Hidden on screen. Screen readers still need a way to close the menu. */}
            <div className="sr-only">
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close menu"
                  className="flex size-9 items-center justify-center rounded-full outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X aria-hidden="true" className="size-5" />
                </button>
              </Dialog.Close>
            </div>

            <Link
              href="/account"
              replace
              onClick={follow}
              className="mt-1 flex items-center gap-3 rounded-2xl border p-3 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
            >
              <UserAvatar user={user} className="size-11" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{user.displayName ?? user.email}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs">
                  <span className="text-muted-foreground">{user.plan.name}</span>
                  <span
                    className={cn(
                      level === "low" && "text-warning",
                      level === "exhausted" && "text-destructive",
                      level === "ok" && "text-muted-foreground",
                    )}
                  >
                    {allowanceText(user)}
                  </span>
                </span>
              </span>
              <ChevronRight aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground" />
            </Link>

            <div className="mt-2 flex flex-col border-t pt-2">
              <Link href="/" replace onClick={follow} className={ROW_CLASS}>
                <Plus aria-hidden="true" className="size-[19px] text-muted-foreground" />
                New project
              </Link>
              <Link href={APP_LINKS.plans} replace onClick={follow} className={ROW_CLASS}>
                <CreditCard aria-hidden="true" className="size-[19px] text-muted-foreground" />
                Plans
              </Link>
              <button
                type="button"
                className={ROW_CLASS}
                onClick={() => {
                  helpRequested.current = true;
                  setOpen(false);
                  setHelpOpen(true);
                }}
              >
                <LifeBuoy aria-hidden="true" className="size-[19px] text-muted-foreground" />
                Help
              </button>
              <button
                type="button"
                className={ROW_CLASS}
                onClick={() => {
                  helpRequested.current = true;
                  setOpen(false);
                  setLanguageOpen(true);
                }}
              >
                <Languages aria-hidden="true" className="size-[19px] text-muted-foreground" />
                <span className="flex-1 text-left">Voice language</span>
                <span className="max-w-[45%] truncate text-xs text-muted-foreground">{voiceLanguageLabel(voiceLanguage)}</span>
              </button>
              <Link href="/passkeys" replace onClick={follow} className={ROW_CLASS}>
                <KeyRound aria-hidden="true" className="size-[19px] text-muted-foreground" />
                Passkeys
              </Link>
              {user.role === "admin" && (
                <Link href={APP_LINKS.admin} replace onClick={follow} className={ROW_CLASS}>
                  <Users aria-hidden="true" className="size-[19px] text-muted-foreground" />
                  Admin panel
                </Link>
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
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
