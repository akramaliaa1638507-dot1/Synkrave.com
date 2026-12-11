"use client";

import { LoaderCircle } from "lucide-react";
import { Dialog } from "radix-ui";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ADMIN_GRANT_MAX, ADMIN_REASON_MAX, ADMIN_REASON_MIN } from "@/lib/api/admin";
import { cn } from "@/lib/utils";

/**
 * The two confirm dialogs of the admin user screen, ported from mobile-app/components/admin/
 * ReasonModal.tsx and CreditsModal.tsx. Every change asks for a reason first (3 to 300
 * characters, the same rule as the server), because the server stores it in the audit log. A
 * dialog cannot be closed while its request is running, so the answer is never lost.
 */

function DialogShell({
  open,
  busy,
  onCancel,
  title,
  description,
  children,
}: {
  open: boolean;
  busy: boolean;
  onCancel: () => void;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onCancel();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 max-h-[90dvh] w-[calc(100%-2.5rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border bg-card p-5 outline-none">
          <Dialog.Title className="text-lg font-bold">{title}</Dialog.Title>
          <Dialog.Description className="mt-1.5 mb-4 text-sm text-muted-foreground">{description}</Dialog.Description>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function ReasonField({ value, onChange, disabled, placeholder }: { value: string; onChange: (next: string) => void; disabled: boolean; placeholder: string }) {
  return (
    <>
      <label htmlFor="admin-reason" className="mb-1.5 block text-[13px] font-semibold">
        Reason (required)
      </label>
      <textarea
        id="admin-reason"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        maxLength={ADMIN_REASON_MAX}
        rows={3}
        placeholder={placeholder}
        className="min-h-20 w-full resize-none rounded-lg border border-input bg-background p-2.5 text-base outline-none placeholder:text-muted-foreground/60 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20 disabled:opacity-60"
      />
      <p className="mt-1 mb-3 text-right text-xs text-muted-foreground">
        {value.trim().length}/{ADMIN_REASON_MAX}
      </p>
    </>
  );
}

function ErrorLine({ text }: { text: string | null }) {
  if (text === null) return null;
  return (
    <p role="status" className="mb-3 text-sm text-destructive">
      {text}
    </p>
  );
}

function ReasonForm({
  confirmLabel,
  destructive,
  busy,
  errorText,
  onCancel,
  onConfirm,
}: {
  confirmLabel: string;
  destructive: boolean;
  busy: boolean;
  errorText: string | null;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  const trimmed = reason.trim();
  const valid = trimmed.length >= ADMIN_REASON_MIN;

  return (
    <>
      <ReasonField value={reason} onChange={setReason} disabled={busy} placeholder="Why are you making this change?" />
      <ErrorLine text={errorText} />
      <div className="flex gap-2.5">
        <Button variant="outline" onClick={onCancel} disabled={busy} className="h-11 flex-1">
          Cancel
        </Button>
        <Button
          variant={destructive ? "destructive" : "default"}
          onClick={() => onConfirm(trimmed)}
          disabled={!valid || busy}
          className="h-11 flex-1"
        >
          {busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
          {confirmLabel}
        </Button>
      </div>
    </>
  );
}

export function ReasonDialog({
  open,
  title,
  message,
  confirmLabel,
  destructive,
  busy,
  errorText,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  destructive: boolean;
  busy: boolean;
  errorText: string | null;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}) {
  return (
    <DialogShell open={open} busy={busy} onCancel={onCancel} title={title} description={message}>
      <ReasonForm
        confirmLabel={confirmLabel}
        destructive={destructive}
        busy={busy}
        errorText={errorText}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />
    </DialogShell>
  );
}

function CreditsForm({
  busy,
  errorText,
  onCancel,
  onConfirm,
}: {
  busy: boolean;
  errorText: string | null;
  onCancel: () => void;
  onConfirm: (amount: number, reason: string) => void;
}) {
  const [amountText, setAmountText] = useState("");
  const [reason, setReason] = useState("");

  const amount = amountText === "" ? Number.NaN : Number.parseInt(amountText, 10);
  const amountValid = Number.isInteger(amount) && amount >= 1 && amount <= ADMIN_GRANT_MAX;
  const overMax = Number.isInteger(amount) && amount > ADMIN_GRANT_MAX;
  const trimmed = reason.trim();
  const canSubmit = amountValid && trimmed.length >= ADMIN_REASON_MIN && !busy;

  return (
    <>
      <label htmlFor="admin-credits" className="mb-1.5 block text-[13px] font-semibold">
        Credits (1 to {ADMIN_GRANT_MAX})
      </label>
      <input
        id="admin-credits"
        value={amountText}
        onChange={(event) => setAmountText(event.target.value.replace(/[^0-9]/g, "").slice(0, 4))}
        disabled={busy}
        inputMode="numeric"
        autoComplete="off"
        placeholder="e.g. 50"
        aria-invalid={overMax}
        className={cn(
          "h-12 w-full rounded-lg border bg-background px-3.5 text-base outline-none placeholder:text-muted-foreground/60 focus-visible:ring-[3px] focus-visible:ring-ring/20 disabled:opacity-60",
          overMax ? "border-destructive" : "border-input focus-visible:border-ring",
        )}
      />
      {overMax ? (
        <p className="mt-1 mb-3 text-xs text-destructive">Maximum is {ADMIN_GRANT_MAX} per grant.</p>
      ) : (
        <div className="h-4" />
      )}

      <ReasonField value={reason} onChange={setReason} disabled={busy} placeholder="Why are you granting these credits?" />
      <ErrorLine text={errorText} />
      <div className="flex gap-2.5">
        <Button variant="outline" onClick={onCancel} disabled={busy} className="h-11 flex-1">
          Cancel
        </Button>
        <Button onClick={() => onConfirm(amount, trimmed)} disabled={!canSubmit} className="h-11 flex-1">
          {busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
          Grant credits
        </Button>
      </div>
    </>
  );
}

export function CreditsDialog({
  open,
  email,
  busy,
  errorText,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  email: string;
  busy: boolean;
  errorText: string | null;
  onCancel: () => void;
  onConfirm: (amount: number, reason: string) => void;
}) {
  return (
    <DialogShell
      open={open}
      busy={busy}
      onCancel={onCancel}
      title="Grant credits"
      description={`Adds credits to ${email}. They expire 365 days from now. This panel cannot take credits back, so check the number before confirming.`}
    >
      <CreditsForm busy={busy} errorText={errorText} onCancel={onCancel} onConfirm={onConfirm} />
    </DialogShell>
  );
}
