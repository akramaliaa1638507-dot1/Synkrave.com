"use client";

import {
  ChevronRight,
  Monitor,
  CreditCard,
  Cpu,
  Globe,
  Languages,
  LifeBuoy,
  LoaderCircle,
  Layers,
  LogOut,
  Menu,
  Repeat,
  Search,
  Smartphone,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { Dialog } from "radix-ui";
import { useRef, useState } from "react";
import { HelperChat } from "@/components/helper/helper-chat";
import { VoiceLanguageDialog } from "@/components/home/voice-language-dialog";
import { UserAvatar } from "@/components/app/user-avatar";
import { useLogout } from "@/hooks/use-auth-actions";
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
 * The recent projects list. It is only drawn while the menu is open, so the projects request is
 * only made then. With a search text it filters the list by name.
 */
function RecentProjects({ userId, query, onNavigate }: { userId: string; query: string; onNavigate: () => void }) {
  const projects = useProjects(userId, "active");
  const needle = query.trim().toLowerCase();

  if (projects.isPending) {
    return (
      <p className="flex items-center gap-2 px-2 py-2 text-sm text-muted-foreground" aria-busy="true">
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        Loading projects
      </p>
    );
  }
  if (projects.isError) {
    return <p className="px-2 py-2 text-sm text-muted-foreground">Couldn&apos;t load your projects.</p>;
  }

  const all = projects.data;
  const shown = needle === "" ? all.slice(0, 8) : all.filter((project) => project.name.toLowerCase().includes(needle)).slice(0, 20);

  if (shown.length === 0) {
    return <p className="px-2 py-2 text-sm text-muted-foreground">{needle === "" ? "No projects yet." : "No project matches."}</p>;
  }

  return (
    <ul className="flex flex-col">
      {shown.map((project) => (
        <li key={project.id}>
          <Link href={`/project/${encodeURIComponent(project.id)}`} onClick={onNavigate} className={ROW_CLASS}>
            <KindIcon kind={project.kind} />
            <span className="min-w-0 flex-1 truncate">{project.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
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
  const [query, setQuery] = useState("");
  // Set when Help or Voice language is chosen so the closing menu does not pull focus back over the window that opens.
  const helpRequested = useRef(false);
  const logout = useLogout();
  const level = user.credits?.level ?? "ok";
  const close = () => setOpen(false);

  const logoutLabel = logout.isPending ? "Logging out…" : logout.isError ? "Couldn't log out. Try again" : "Log out";

  return (
    <>
      <Dialog.Root
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setQuery("");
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
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              if (helpRequested.current) {
                event.preventDefault();
                helpRequested.current = false;
              }
            }}
            className="fixed inset-y-0 right-0 z-50 flex w-[88%] max-w-[360px] flex-col border-l bg-background p-4 outline-none data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:animate-in data-[state=open]:slide-in-from-right"
          >
            <Dialog.Title className="sr-only">Menu</Dialog.Title>

            <div className="flex justify-end">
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
              onClick={close}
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

            <label className="mt-3 flex h-10 items-center gap-2 rounded-full border px-3.5 text-sm focus-within:ring-2 focus-within:ring-ring">
              <Search aria-hidden="true" className="size-[17px] shrink-0 text-muted-foreground" />
              <span className="sr-only">Search projects</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search projects"
                className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
              />
            </label>

            <p className="mt-4 mb-1 px-2 text-xs text-muted-foreground">Recent</p>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <RecentProjects userId={user.id} query={query} onNavigate={close} />
            </div>

            <div className="mt-2 flex flex-col border-t pt-2">
              <Link href={APP_LINKS.plans} onClick={close} className={ROW_CLASS}>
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
              {user.role === "admin" && (
                <Link href={APP_LINKS.admin} onClick={close} className={ROW_CLASS}>
                  <Users aria-hidden="true" className="size-[19px] text-muted-foreground" />
                  Admin panel
                </Link>
              )}
              <button
                type="button"
                className={cn(ROW_CLASS, logout.isError && "text-destructive")}
                onClick={() => {
                  // The menu stays open while the request runs so a failure can be seen. On success
                  // this whole screen is replaced by the sign-in screen.
                  if (!logout.isPending) logout.mutate();
                }}
              >
                <LogOut aria-hidden="true" className="size-[19px] text-muted-foreground" />
                {logoutLabel}
              </button>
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
