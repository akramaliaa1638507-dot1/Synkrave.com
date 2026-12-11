"use client";

import { LoaderCircle } from "lucide-react";
import { useState, type ReactNode } from "react";
import { CreditsDialog, ReasonDialog } from "@/components/admin/admin-dialogs";
import { AdminHeader, Badge } from "@/components/admin/admin-parts";
import { Button } from "@/components/ui/button";
import { useAdminUser, useGrantAdminCredits, useUpdateAdminUser } from "@/hooks/use-admin";
import type { AdminUserChange } from "@/lib/api/admin";
import { describeApiError } from "@/lib/api/describe-error";
import type { Tier } from "@/lib/api/types";
import { describeAuditChange } from "@/lib/admin-audit-text";
import { cn } from "@/lib/utils";

/**
 * One user, ported from mobile-app/app/admin/user.tsx: facts, usage, subscription, the things an
 * admin can change (plan, access, role, credits) and the last admin actions. Every change asks
 * for a reason first, which the server stores in the audit log. The server also refuses to edit
 * your own account, to remove the last active admin, and to change the plan of someone with an
 * active subscription. Those answers are shown as they come.
 */

const TIERS: Tier[] = ["free", "starter", "pro", "elite", "enterprise"];

interface Pending {
  title: string;
  message: string;
  confirmLabel: string;
  destructive: boolean;
  change: AdminUserChange;
  success: string;
}

function formatDateTime(value: string | null): string {
  return value === null ? "never" : new Date(value).toLocaleString();
}

function Card({ heading, children }: { heading?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-xl border bg-card p-3.5">
      {heading !== undefined && <h2 className="text-[15px] font-bold">{heading}</h2>}
      {children}
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 text-[13px]">
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right break-words">{value}</span>
    </div>
  );
}

function SubHeading({ text, className }: { text: string; className?: string }) {
  return <h3 className={cn("text-xs font-semibold tracking-wider text-muted-foreground uppercase", className)}>{text}</h3>;
}

export function AdminUserScreen({ userId, targetId }: { userId: string; targetId: string }) {
  const query = useAdminUser(userId, targetId);
  const update = useUpdateAdminUser(userId, targetId);
  const grant = useGrantAdminCredits(userId, targetId);
  const [pending, setPending] = useState<Pending | null>(null);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const detail = query.data;
  const user = detail?.user;
  const isSelf = targetId === userId;
  const disabled = user !== undefined && user.disabledAt !== null;

  const askReason = (next: Pending) => {
    update.reset();
    setNotice(null);
    setPending(next);
  };

  const cancelReason = () => {
    update.reset();
    setPending(null);
  };

  const confirmReason = (reason: string) => {
    if (pending === null) return;
    const { change, success } = pending;
    update.mutate(
      { change, reason },
      {
        onSuccess: () => {
          setNotice(success);
          setPending(null);
        },
      },
    );
  };

  const openCredits = () => {
    grant.reset();
    setNotice(null);
    setCreditsOpen(true);
  };

  const cancelCredits = () => {
    grant.reset();
    setCreditsOpen(false);
  };

  const confirmCredits = (amount: number, reason: string) => {
    grant.mutate(
      { amount, reason },
      {
        onSuccess: (result) => {
          setNotice(`Added ${result.granted} ${result.granted === 1 ? "credit" : "credits"}. Balance is now ${result.creditBalance}.`);
          setCreditsOpen(false);
        },
      },
    );
  };

  return (
    <div className="flex flex-col gap-3 pb-10">
      <AdminHeader
        title="Admin: User"
        backHref="/admin"
        backLabel="Back to users"
        onRefresh={() => void query.refetch()}
        refreshing={query.isFetching}
      />

      {query.isPending && (
        <div className="flex justify-center py-8" aria-busy="true">
          <LoaderCircle aria-hidden="true" className="size-6 animate-spin text-brand" />
        </div>
      )}

      {query.isError && detail === undefined && (
        <p role="status" className="py-8 text-center text-sm text-destructive">
          Couldn&apos;t load this user. {describeApiError(query.error)}
        </p>
      )}

      {notice !== null && (
        <p role="status" className="rounded-xl border border-brand px-3 py-2 text-sm">
          {notice}
        </p>
      )}

      {detail !== undefined && user !== undefined && (
        <>
          <Card>
            <p className="text-base font-bold break-words">{user.email}</p>
            {user.displayName !== null && user.displayName !== "" && (
              <p className="text-[13px] text-muted-foreground">{user.displayName}</p>
            )}
            <div className="flex flex-wrap gap-1.5">
              <Badge label={user.tier} className="border-brand text-brand" />
              {user.role === "admin" && <Badge label="admin" className="border-warning text-warning" />}
              {disabled && <Badge label="disabled" className="border-destructive text-destructive" />}
            </div>
            <Fact label="Plan" value={user.tier} />
            <Fact label="Role" value={user.role} />
            <Fact label="Status" value={disabled ? `Disabled ${formatDateTime(user.disabledAt)}` : "Active"} />
            <Fact
              label="Sign-in"
              value={[user.hasPassword ? "password" : null, user.hasGoogle ? "Google" : null].filter(Boolean).join(" + ") || "none"}
            />
            <Fact label="Email verified" value={user.emailVerifiedAt !== null ? formatDateTime(user.emailVerifiedAt) : "no"} />
            <Fact label="Joined" value={formatDateTime(user.createdAt)} />
            <Fact label="Last login" value={formatDateTime(user.lastLoginAt)} />
          </Card>

          <Card heading="Usage">
            <Fact label="Projects" value={String(detail.usage.projects)} />
            <Fact label="Generations" value={String(detail.usage.generations)} />
            <Fact label="Credits left" value={String(detail.usage.creditBalance)} />
          </Card>

          <Card heading="Subscription">
            {detail.subscription !== null ? (
              <>
                <Fact label="Status" value={`${detail.subscription.status}${detail.subscription.cancelled ? " (cancelled)" : ""}`} />
                <Fact label="Plan" value={`${detail.subscription.tier}, ${detail.subscription.billingInterval}`} />
                <Fact label="Renews" value={detail.subscription.renewsAt !== null ? formatDateTime(detail.subscription.renewsAt) : "n/a"} />
                <Fact label="Ends" value={detail.subscription.endsAt !== null ? formatDateTime(detail.subscription.endsAt) : "n/a"} />
              </>
            ) : (
              <p className="text-[13px] text-muted-foreground">No subscription on record.</p>
            )}
          </Card>

          <Card heading="Controls">
            {isSelf ? (
              <p className="text-[13px] text-muted-foreground">
                This is your own account. The server does not allow changing it here. Use a second admin account.
              </p>
            ) : (
              <>
                <SubHeading text="Change plan" />
                <div className="flex flex-wrap gap-2" role="group" aria-label="Change plan">
                  {TIERS.map((tier) => {
                    const current = user.tier === tier;
                    return (
                      <button
                        key={tier}
                        type="button"
                        disabled={current}
                        aria-pressed={current}
                        onClick={() =>
                          askReason({
                            title: `Move to ${tier}?`,
                            message: `Changes the plan from ${user.tier} to ${tier}. It does not grant or remove credits. The server refuses this while the person has an active subscription.`,
                            confirmLabel: "Change plan",
                            destructive: false,
                            change: { tier },
                            success: `${user.email} is now on ${tier}.`,
                          })
                        }
                        className={cn(
                          "h-10 rounded-full border px-3.5 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          current ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent",
                        )}
                      >
                        {tier}
                      </button>
                    );
                  })}
                </div>

                <SubHeading text="Credits" className="mt-3" />
                <Button variant="outline" onClick={openCredits} className="h-11 border-primary text-primary">
                  Grant credits
                </Button>

                <SubHeading text="Access" className="mt-3" />
                <Button
                  variant="outline"
                  onClick={() =>
                    askReason({
                      title: disabled ? "Re-enable this account?" : "Disable this account?",
                      message: disabled
                        ? "They will be able to sign in again."
                        : "They will be signed out and unable to sign in until you re-enable the account.",
                      confirmLabel: disabled ? "Re-enable" : "Disable",
                      destructive: !disabled,
                      change: { disabled: !disabled },
                      success: disabled ? `${user.email} can sign in again.` : `${user.email} is disabled.`,
                    })
                  }
                  className={cn("h-11", disabled ? "border-primary text-primary" : "border-destructive text-destructive")}
                >
                  {disabled ? "Re-enable account" : "Disable account"}
                </Button>

                <SubHeading text="Role" className="mt-3" />
                <Button
                  variant="outline"
                  onClick={() =>
                    askReason({
                      title: user.role === "admin" ? "Remove admin role?" : "Make this person an admin?",
                      message:
                        user.role === "admin"
                          ? "They will lose access to the admin panel immediately. The server refuses this if they are the only active admin."
                          : "Admins can see every user and change plans and access. Only do this for someone you fully trust.",
                      confirmLabel: user.role === "admin" ? "Remove admin" : "Make admin",
                      destructive: true,
                      change: { role: user.role === "admin" ? "user" : "admin" },
                      success: user.role === "admin" ? `${user.email} is no longer an admin.` : `${user.email} is now an admin.`,
                    })
                  }
                  className={cn("h-11", user.role === "admin" ? "border-destructive text-destructive" : "border-warning text-warning")}
                >
                  {user.role === "admin" ? "Remove admin role" : "Make admin"}
                </Button>
              </>
            )}
          </Card>

          <Card heading="Recent admin actions">
            {detail.recentActions.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">Nothing yet.</p>
            ) : (
              <ul className="flex flex-col">
                {detail.recentActions.map((entry) => (
                  <li key={entry.id} className="mt-1 border-t pt-2 first:mt-0 first:border-t-0 first:pt-0">
                    <p className="text-[13px] break-words">
                      {describeAuditChange(entry.action, entry.beforeState, entry.afterState) || entry.action}
                    </p>
                    {entry.reason !== null && entry.reason !== "" && (
                      <p className="mt-0.5 text-xs break-words text-muted-foreground">Reason: {entry.reason}</p>
                    )}
                    <p className="mt-0.5 text-xs break-words text-muted-foreground">
                      {entry.actorEmail} · {formatDateTime(entry.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}

      <ReasonDialog
        open={pending !== null}
        title={pending?.title ?? ""}
        message={pending?.message ?? ""}
        confirmLabel={pending?.confirmLabel ?? "Confirm"}
        destructive={pending?.destructive ?? false}
        busy={update.isPending}
        errorText={update.isError ? `Couldn't save. ${describeApiError(update.error)}` : null}
        onCancel={cancelReason}
        onConfirm={confirmReason}
      />

      <CreditsDialog
        open={creditsOpen}
        email={user?.email ?? ""}
        busy={grant.isPending}
        errorText={grant.isError ? `Couldn't grant credits. ${describeApiError(grant.error)}` : null}
        onCancel={cancelCredits}
        onConfirm={confirmCredits}
      />
    </div>
  );
}
