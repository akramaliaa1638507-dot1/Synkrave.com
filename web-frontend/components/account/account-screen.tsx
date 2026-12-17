"use client";

import { ArrowLeft, FileText, LifeBuoy, Lock, LogOut, MessageSquare, Settings, ShieldOff, Trash2, TrendingUp, Users } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { AccountRow } from "@/components/account/account-row";
import { DeleteAccountForm } from "@/components/account/delete-account-form";
import { FeedbackForm } from "@/components/account/feedback-form";
import { UserAvatar } from "@/components/app/user-avatar";
import { Button } from "@/components/ui/button";
import { useLogoutAll } from "@/hooks/use-account-actions";
import { useLogout } from "@/hooks/use-auth-actions";
import { describeApiError } from "@/lib/api/describe-error";
import type { AuthUser } from "@/lib/api/types";
import { APP_LINKS } from "@/lib/app-links";
import { BRAND } from "@/lib/brand";
import { limitOf, priceOf, tierBadgeClass } from "@/lib/plan-display";
import { cn } from "@/lib/utils";

const CONFIRM_WINDOW_MS = 4000;

/**
 * The Account page, ported from mobile-app/app/account.tsx: who is signed in, the plan, the routine
 * actions, and Delete account at the very bottom.
 *
 * Differences from the old screen: feedback and delete are panels on the page, not pop-ups. The
 * Admin panel row opens the live site (the admin screens are not built here yet), and so does
 * Manage plan (the Plans page is not built here yet).
 */
export function AccountScreen({ user }: { user: AuthUser }) {
  const logout = useLogout();
  const logoutAll = useLogoutAll();
  const [confirmAll, setConfirmAll] = useState(false);
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const isFree = user.tier === "free";
  const displayName = user.displayName?.trim() || user.email.split("@")[0] || user.email;
  const signOutError = logout.isError ? logout.error : logoutAll.isError ? logoutAll.error : null;

  const handleLogoutAll = () => {
    if (logoutAll.isPending) return;
    if (!confirmAll) {
      setConfirmAll(true);
      confirmTimer.current = setTimeout(() => setConfirmAll(false), CONFIRM_WINDOW_MS);
      return;
    }
    if (confirmTimer.current !== null) clearTimeout(confirmTimer.current);
    setConfirmAll(false);
    logoutAll.mutate();
  };

  const openFeedback = () => {
    setDeleteOpen(false);
    setFeedbackOpen(true);
  };

  const openDelete = () => {
    setFeedbackOpen(false);
    setDeleteOpen(true);
  };

  return (
    <div className="flex flex-col gap-5 pb-10">
      <div className="relative flex h-10 items-center justify-center">
        <Link
          href="/"
          aria-label="Back"
          className="absolute left-0 flex size-10 items-center justify-center rounded-md outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft aria-hidden="true" className="size-[22px]" />
        </Link>
        <h1 className="text-[17px] font-semibold">Account</h1>
      </div>

      <div className="flex items-center gap-3.5">
        <UserAvatar user={user} className={cn("size-[60px] text-lg", tierBadgeClass(user.tier).split(" ")[0])} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="truncate text-[19px] font-bold">{displayName}</p>
          <p className="truncate text-sm text-muted-foreground">{user.email}</p>
          {user.role === "admin" && <p className="mt-0.5 text-[10px] font-bold tracking-[0.16em] text-brand">ADMIN</p>}
        </div>
      </div>

      <section className="flex flex-col gap-1 rounded-2xl border bg-card p-4">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">CURRENT PLAN</p>
          <span
            className={cn("rounded-[10px] border px-2 py-0.5 text-[10px] font-bold tracking-[0.14em] uppercase", tierBadgeClass(user.tier))}
          >
            {user.plan.name}
          </span>
        </div>
        <p className="mt-1.5 text-[22px] font-bold">{priceOf(user.plan)}</p>
        <p className="text-[13px] text-muted-foreground">{limitOf(user.plan)}</p>
        <Button asChild variant={isFree ? "default" : "outline"} className={cn("mt-3 h-11", !isFree && "w-fit text-brand")}>
          <Link href={APP_LINKS.plans}>
            {isFree ? <TrendingUp aria-hidden="true" className="size-4" /> : <Settings aria-hidden="true" className="size-4" />}
            {isFree ? "Upgrade" : "Manage plan"}
          </Link>
        </Button>
      </section>

      <section className="flex flex-col rounded-2xl border bg-card p-2">
        {user.role === "admin" && (
          <AccountRow icon={<Users aria-hidden="true" className="size-[17px]" />} label="Admin panel" href={APP_LINKS.admin} />
        )}
        <AccountRow
          icon={<LifeBuoy aria-hidden="true" className="size-[17px]" />}
          label="Contact support"
          sublabel={BRAND.supportEmail}
          href={`mailto:${BRAND.supportEmail}?subject=Support%20request`}
        />
        <AccountRow icon={<MessageSquare aria-hidden="true" className="size-[17px]" />} label="Send feedback" onClick={openFeedback} />
        <AccountRow icon={<FileText aria-hidden="true" className="size-[17px]" />} label="Terms of Service" href={BRAND.termsUrl} />
        <AccountRow icon={<Lock aria-hidden="true" className="size-[17px]" />} label="Privacy Policy" href={BRAND.privacyUrl} />
        <AccountRow
          icon={<LogOut aria-hidden="true" className="size-[17px]" />}
          label={logout.isPending ? "Logging out…" : "Log out"}
          onClick={() => {
            if (!logout.isPending) logout.mutate();
          }}
          disabled={logout.isPending}
        />
        <AccountRow
          icon={<ShieldOff aria-hidden="true" className="size-[17px]" />}
          label={logoutAll.isPending ? "Logging out…" : confirmAll ? "Tap again to log out everywhere" : "Log out of all devices"}
          onClick={handleLogoutAll}
          tone={confirmAll ? "warning" : "default"}
          disabled={logoutAll.isPending}
        />
      </section>

      {signOutError !== null && (
        <p role="status" className="text-sm text-destructive">
          Couldn&apos;t log out. {describeApiError(signOutError)}
        </p>
      )}

      {feedbackOpen && <FeedbackForm onClose={() => setFeedbackOpen(false)} />}

      <section className="mt-2 flex flex-col gap-2.5">
        <p className="text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">DANGER ZONE</p>
        {deleteOpen ? (
          <DeleteAccountForm onCancel={() => setDeleteOpen(false)} />
        ) : (
          <>
            <Button
              variant="outline"
              onClick={openDelete}
              disabled={!isFree}
              className="h-11 w-fit border-destructive text-destructive hover:text-destructive"
            >
              <Trash2 aria-hidden="true" className="size-4" />
              Delete account
            </Button>
            <p className="max-w-[340px] text-[12.5px] leading-[17px] text-muted-foreground">
              {isFree
                ? "This permanently removes your account and all of its data. This cannot be undone."
                : "Your paid plan is still active. Cancel your subscription first, then you can delete your account once the plan ends."}
            </p>
          </>
        )}
      </section>
    </div>
  );
}
