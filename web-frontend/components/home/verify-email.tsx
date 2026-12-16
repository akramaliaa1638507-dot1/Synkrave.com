"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api/client";
import { confirmVerifyCode, sendVerifyCode } from "@/lib/api/verify-email";

/** Shown when the server refuses a run with email_not_verified. */
export function VerifyEmail({ onVerified }: { onVerified: () => void }) {
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setMessage(null);
    try {
      await work();
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const send = () =>
    run(async () => {
      const result = await sendVerifyCode();
      if (result.verified) onVerified();
      else setSent(true);
    });

  const confirm = () =>
    run(async () => {
      await confirmVerifyCode(code.trim());
      onVerified();
    });

  return (
    <div className="flex shrink-0 flex-col gap-3 rounded-2xl border p-4">
      <p className="text-sm">{sent ? "Enter the 6-digit code we emailed you." : "Confirm your email to generate."}</p>
      {sent && (
        <Input
          value={code}
          onChange={(event) => setCode(event.target.value)}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          aria-label="6-digit code"
        />
      )}
      {message !== null && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
      <div className="flex gap-2">
        {sent && (
          <Button onClick={() => void confirm()} disabled={busy || code.trim().length !== 6}>
            Confirm
          </Button>
        )}
        <Button variant={sent ? "ghost" : "default"} onClick={() => void send()} disabled={busy}>
          {sent ? "Send again" : "Send code"}
        </Button>
      </div>
    </div>
  );
}
