"use client";

import { ArrowLeft, FileText, LifeBuoy, Lock, LogOut, MessageSquare, Settings, Trash2, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AccountRow } from "@/components/account/account-row";
import { DeleteAccountForm } from "@/components/account/delete-account-form";
import { FeedbackForm } from "@/components/account/feedback-form";
import { UserAvatar } from "@/components/app/user-avatar";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useLogoutAll } from "@/hooks/use-account-actions";
import { useLogout } from "@/hooks/use-auth-actions";
import { usePortal } from "@/hooks/use-plans";
import { describeApiError } from "@/lib/api/describe-error";
import type { AuthUser } from "@/lib/api/types";
import { APP_LINKS } from "@/lib/app-links";
import { BRAND } from "@/lib/brand";
import { limitOf, priceOf, tierBadgeClass } from "@/lib/plan-display";
import { cn } from "@/lib/utils";

/**
 * The Account page, ported from mobile-app/app/account.tsx: who is signed in, the plan, the routine
 * actions, and Delete account at the very bottom.
 *
 * Differences from the old screen: feedback and delete are panels on the page, not pop-ups. The
 * Admin panel link lives in the main menu only.
 * Manage plan (the Plans page is not built here yet).
 */
export function AccountScreen({ user }: { user: AuthUser }) {
  const logout = useLogout();
  const portal = usePortal();
  const logoutAll = useLogoutAll();
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const isFree = user.tier === "free";
  const displayName = user.displayName?.trim() || user.email.split("@")[0] || user.email;
  const signOutError = logout.isError ? logout.error : logoutAll.isError ? logoutAll.error : null;

  const openFeedback = () => {
    setFeedbackOpen(true);
  };

  const openDelete = () => {
    setFeedbackOpen(false);
    setDeleteOpen(true);
  };

  return (
    <div className="flex flex-col gap-2">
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
        <UserAvatar user={user} className={cn("size-11 text-base", tierBadgeClass(user.tier).split(" ")[0])} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="truncate text-[19px] font-bold">{displayName}</p>
          <p className="truncate text-sm text-muted-foreground">{user.email}</p>
          {user.role === "admin" && <p className="mt-0.5 text-[10px] font-bold tracking-[0.16em] text-brand">ADMIN</p>}
        </div>
      </div>

      <section className="flex flex-col gap-1 rounded-2xl border bg-card px-4 py-3">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">CURRENT PLAN</p>
          <span
            className={cn("rounded-[10px] border px-2 py-0.5 text-[10px] font-bold tracking-[0.14em] uppercase", tierBadgeClass(user.tier))}
          >
            {user.plan.name}
          </span>
        </div>
        <p className="text-xl font-bold">{priceOf(user.plan)}</p>
        <p className="text-[13px] text-muted-foreground">{limitOf(user.plan)}</p>
        {user.endsAt ? (
          <p className="text-[13px] font-semibold">
            Cancelled. Your plan ends on {new Date(user.endsAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}.
          </p>
        ) : null}
        <Button asChild variant={isFree ? "default" : "outline"} className={cn("mt-1 h-10", !isFree && "w-fit text-brand")}>
          <Link href={APP_LINKS.plans}>
            {isFree ? <TrendingUp aria-hidden="true" className="size-4" /> : <Settings aria-hidden="true" className="size-4" />}
            {isFree ? "Upgrade" : "Manage plan"}
          </Link>
        </Button>
      </section>

      <section className="flex flex-col rounded-2xl border bg-card p-2">
        <AccountRow
          icon={<LifeBuoy aria-hidden="true" className="size-[17px]" />}
          label="Contact support"
          href={`mailto:${BRAND.supportEmail}?subject=Support%20request`}
        />
        <AccountRow icon={<MessageSquare aria-hidden="true" className="size-[17px]" />} label="Send feedback" onClick={openFeedback} />
        <AccountRow icon={<FileText aria-hidden="true" className="size-[17px]" />} label="Terms of Service" href={BRAND.termsUrl} />
        <AccountRow icon={<Lock aria-hidden="true" className="size-[17px]" />} label="Privacy Policy" href={BRAND.privacyUrl} />
        <AccountRow
          icon={<LogOut aria-hidden="true" className="size-[17px]" />}
          label={logout.isPending || logoutAll.isPending ? "Logging out…" : "Log out"}
          onClick={() => setLogoutOpen(true)}
          disabled={logout.isPending || logoutAll.isPending}
        />
      </section>

      {signOutError !== null && (
        <p role="status" className="text-sm text-destructive">
          Couldn&apos;t log out. {describeApiError(signOutError)}
        </p>
      )}

      {feedbackOpen && <FeedbackForm onClose={() => setFeedbackOpen(false)} />}

      <section className="flex flex-col gap-1">
        <p className="text-[11px] font-semibold tracking-[0.18em] text-destructive">DANGER ZONE</p>
        <Button
          variant="outline"
          onClick={openDelete}
          disabled={!isFree}
          className="h-11 w-full border-destructive text-destructive hover:text-destructive"
        >
          <Trash2 aria-hidden="true" className="size-4" />
          Delete account
        </Button>
        {!isFree && (
          <p className="text-[12.5px] leading-[17px] text-muted-foreground">
            {user.endsAt ? "You can delete your account after your plan ends." : "Your paid plan is still active. Cancel your subscription first, then you can delete your account once the plan ends."}
          </p>
        )}
        {!isFree && (
          <Button variant="outline" className="h-11 w-full" disabled={portal.isPending} onClick={() => portal.mutate()}>
            {user.endsAt ? "Billing portal" : "Cancel subscription"}
          </Button>
        )}
        {portal.isError && (
          <p role="status" className="text-sm text-destructive">
            {describeApiError(portal.error)}
          </p>
        )}
      </section>

      <Sheet open={logoutOpen} onOpenChange={setLogoutOpen} title="Log out">
        {[
          { label: "Log out of this device only", run: () => logout.mutate() },
          { label: "Log out of all devices", run: () => logoutAll.mutate() },
        ].map((option) => (
          <Button
            key={option.label}
            variant="outline"
            className="h-12 shrink-0"
            onClick={() => {
              setLogoutOpen(false);
              option.run();
            }}
          >
            {option.label}
          </Button>
        ))}
      </Sheet>

      <Sheet open={deleteOpen} onOpenChange={setDeleteOpen} title="Delete your account">
        <DeleteAccountForm onCancel={() => setDeleteOpen(false)} />
      </Sheet>
    </div>
  );
}
