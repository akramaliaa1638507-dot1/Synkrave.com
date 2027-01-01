"use client";

import { KeyRound, LoaderCircle, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { describePasskeyError, usePasskeys } from "@/hooks/use-passkeys";

const day = (value: string) => new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function PasskeysSection({ userId }: { userId: string }) {
  const { list, add, remove } = usePasskeys(userId);
  const [password, setPassword] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const error = add.error ?? remove.error ?? list.error;

  return (
    <section className="flex flex-col gap-2 rounded-2xl border bg-card px-4 py-3">
      <p className="text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">PASSKEYS</p>
      <p className="text-[13px] text-muted-foreground">Sign in with your fingerprint, face or screen lock.</p>

      {(list.data ?? []).map((key) => (
        <div key={key.id} className="flex items-center gap-2 rounded-lg border p-2 text-sm">
          <KeyRound aria-hidden="true" className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            {key.synced ? "Synced passkey" : "Device passkey"}, added {day(key.createdAt)}
            {key.lastUsedAt !== null && `, last used ${day(key.lastUsedAt)}`}
          </span>
          {confirmId === key.id ? (
            <Button size="sm" variant="outline" disabled={remove.isPending} onClick={() => remove.mutate(key.id)}>
              Remove
            </Button>
          ) : (
            <Button size="sm" variant="ghost" aria-label="Delete passkey" onClick={() => setConfirmId(key.id)}>
              <Trash2 aria-hidden="true" className="size-4" />
            </Button>
          )}
        </div>
      ))}

      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          add.mutate(password, { onSuccess: () => setPassword("") });
        }}
      >
        <Input
          type="password"
          autoComplete="current-password"
          aria-label="Current password"
          placeholder="Current password (leave empty if you only use Google)"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <Button type="submit" disabled={add.isPending}>
          {add.isPending ? (
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          ) : (
            <KeyRound aria-hidden="true" className="size-4" />
          )}
          Add a Passkey
        </Button>
      </form>

      {error !== null && (
        <p role="status" className="text-sm text-destructive">
          {describePasskeyError(error)}
        </p>
      )}
    </section>
  );
}
