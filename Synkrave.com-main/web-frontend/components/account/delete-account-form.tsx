"use client";

import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDeleteAccount } from "@/hooks/use-account-actions";
import { ApiError } from "@/lib/api/client";
import { describeApiError } from "@/lib/api/describe-error";

const CONFIRM_WORD = "DELETE";

function errorText(error: unknown): string {
  if (error instanceof ApiError && error.code === "password_required") {
    return "Enter your password to confirm account deletion.";
  }
  return `Couldn't delete your account. ${describeApiError(error)}`;
}

/**
 * Permanent deletion. The person must type DELETE, and a password when the account has one (the
 * server decides: it answers password_required). On success the session is cleared and the page
 * swaps to the sign-in screen by itself. Ported from the modal in mobile-app/app/account.tsx.
 */
export function DeleteAccountForm({ onCancel }: { onCancel: () => void }) {
  const [confirmText, setConfirmText] = useState("");
  const [password, setPassword] = useState("");
  const remove = useDeleteAccount();

  const canSubmit = confirmText.trim().toUpperCase() === CONFIRM_WORD && !remove.isPending;

  const submit = () => {
    if (!canSubmit) return;
    const trimmed = password.trim();
    remove.mutate(trimmed === "" ? undefined : trimmed);
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-destructive bg-card p-4">
      <h2 className="text-base font-semibold">Delete your account</h2>
      <p className="text-sm text-muted-foreground">
        This permanently deletes your account, your blueprints, and your billing history. This cannot be undone.
      </p>

      <label htmlFor="delete-confirm" className="text-sm font-medium">
        Type {CONFIRM_WORD} to confirm
      </label>
      <Input
        id="delete-confirm"
        value={confirmText}
        onChange={(event) => setConfirmText(event.target.value)}
        placeholder={CONFIRM_WORD}
        autoCapitalize="characters"
        autoCorrect="off"
        autoComplete="off"
        disabled={remove.isPending}
      />

      <label htmlFor="delete-password" className="text-sm font-medium">
        Password (only if your account has one)
      </label>
      <Input
        id="delete-password"
        type="password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder="Your password"
        autoComplete="current-password"
        disabled={remove.isPending}
      />

      {remove.isError && (
        <p role="status" className="text-sm text-destructive">
          {errorText(remove.error)}
        </p>
      )}

      <Button variant="destructive" onClick={submit} disabled={!canSubmit} className="h-11">
        {remove.isPending && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
        Permanently delete my account
      </Button>
      <Button variant="outline" onClick={onCancel} disabled={remove.isPending} className="h-11">
        Cancel
      </Button>
    </div>
  );
}
