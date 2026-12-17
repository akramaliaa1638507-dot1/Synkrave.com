"use client";

import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAddAiTopup, useAdminAiBalance } from "@/hooks/use-admin";
import { describeApiError } from "@/lib/api/describe-error";

function usd(value: number): string {
  return value >= 1 ? `$${value.toFixed(2)}` : `$${value.toFixed(4)}`;
}

/**
 * Estimated AI provider balance for Admin: Stats. The provider has no balance API, so the admin
 * types each top-up and the server subtracts the cost it recorded since then. It can read high
 * if the provider charged for something we did not record, so compare it with the provider's
 * own page now and then and enter a fresh amount to correct it.
 */
export function AdminAiBalanceCard({ userId }: { userId: string }) {
  const query = useAdminAiBalance(userId);
  const add = useAddAiTopup(userId);
  const [amount, setAmount] = useState("");
  const [editing, setEditing] = useState(false);
  const data = query.data;

  const parsed = Number(amount);
  const valid = amount.trim() !== "" && Number.isFinite(parsed) && parsed > 0;

  function submit() {
    if (!valid || add.isPending) return;
    add.mutate(
      { amountUsd: parsed },
      {
        onSuccess: () => {
          setAmount("");
          setEditing(false);
        },
      },
    );
  }

  const low = data?.configured === true && ((data.daysLeft ?? 99) < 7 || (data.remainingUsd ?? 99) < 10);
  const percent =
    data?.configured === true && (data.topUpUsd ?? 0) > 0
      ? Math.max(0, Math.min(100, ((data.remainingUsd ?? 0) / (data.topUpUsd ?? 1)) * 100))
      : 0;

  return (
    <section className="flex flex-col gap-2 rounded-[14px] border bg-card p-3.5">
      <h2 className="mb-0.5 text-[15px] font-bold">AI balance (estimate)</h2>

      {query.isPending && (
        <div className="flex justify-center py-4" aria-busy="true">
          <LoaderCircle aria-hidden="true" className="size-5 animate-spin text-brand" />
        </div>
      )}

      {query.isError && data === undefined && (
        <p role="status" className="text-[13px] text-destructive">
          Couldn&apos;t load the balance. {describeApiError(query.error)}
        </p>
      )}

      {data !== undefined && !data.configured && (
        <p className="text-[13px] text-muted-foreground">
          No top-up entered yet. Enter what you loaded on the AI provider and this card will show what is left. Spent in the last 7 days:{" "}
          {usd(data.spent7Usd)}.
        </p>
      )}

      {data !== undefined && data.configured && (
        <>
          <p className="text-3xl font-bold tracking-tight">{usd(data.remainingUsd ?? 0)}</p>
          <p className="text-[13px] text-muted-foreground">
            Topped up {usd(data.topUpUsd ?? 0)} on {new Date(data.toppedUpAt ?? "").toLocaleDateString()}. Spent since then:{" "}
            {usd(data.spentSinceUsd ?? 0)}
          </p>
          <div className="h-2 rounded bg-accent" role="img" aria-label={`${Math.round(percent)} percent of the top-up left`}>
            <div className="h-2 rounded bg-brand" style={{ width: `${percent}%` }} />
          </div>
          <p className={low ? "text-[13px] font-medium text-warning" : "text-[13px] text-muted-foreground"}>
            {data.daysLeft === null || data.daysLeft === undefined
              ? "Nothing spent in the last 7 days, so there is no days-left figure."
              : `About ${data.daysLeft} days left at the 7-day rate (${usd(data.dailyRateUsd)} a day).`}
          </p>
        </>
      )}

      {data !== undefined && (
        <div className="mt-1">
          {editing ? (
            <div className="flex flex-col gap-2">
              <label htmlFor="ai-topup" className="text-xs text-muted-foreground">
                Balance you now have on the AI provider, in dollars
              </label>
              <Input
                id="ai-topup"
                inputMode="decimal"
                placeholder="50.00"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
              {add.isError && (
                <p role="status" className="text-[13px] text-destructive">
                  Couldn&apos;t save. {describeApiError(add.error)}
                </p>
              )}
              <div className="flex gap-2">
                <Button onClick={submit} disabled={!valid || add.isPending}>
                  {add.isPending ? "Saving..." : "Save"}
                </Button>
                <Button variant="outline" onClick={() => setEditing(false)} disabled={add.isPending}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="outline" onClick={() => setEditing(true)}>
              {data.configured ? "Enter a new top-up" : "Enter top-up"}
            </Button>
          )}
        </div>
      )}

      <p className="text-xs leading-[17px] text-muted-foreground">
        The provider has no balance API, so this is an estimate: your last entered amount minus the cost recorded since. Helper chat and
        anything else we do not record is not counted, so it can read high. You get an email when it falls below $10 or under 7 days left,
        repeated every 3 days until you enter a new top-up.
      </p>
    </section>
  );
}
