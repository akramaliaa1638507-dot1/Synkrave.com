"use client";

import { useMutation } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmUpgrade, previewUpgrade, type UpgradeTier } from "@/lib/api/billing";
import { describeApiError } from "@/lib/api/describe-error";

/** For people who already pay: show the price first, charge only on Confirm. Never retried. */
export function UpgradeButton({ tier, name }: { tier: UpgradeTier; name: string }) {
  const preview = useMutation({ mutationFn: () => previewUpgrade(tier) });
  const confirm = useMutation({ mutationFn: () => confirmUpgrade(tier) });
  const error = confirm.error ?? preview.error;

  if (confirm.isSuccess) {
    return (
      <p role="status" className="mt-4 text-sm">
        Done. Your new plan and credits appear within a minute. Reload this page to see them.
      </p>
    );
  }

  return (
    <div className="mt-4 flex flex-col gap-2">
      {preview.data === undefined ? (
        <Button onClick={() => preview.mutate()} disabled={preview.isPending} className="h-12 rounded-xl text-base">
          {preview.isPending && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
          Upgrade to {name}
        </Button>
      ) : (
        <>
          <p className="text-sm">
            Your saved card is charged {preview.data.amount} now, and you get {preview.data.credits.toLocaleString("en-US")} extra credits.
          </p>
          <Button onClick={() => confirm.mutate()} disabled={confirm.isPending || confirm.isError} className="h-12 rounded-xl text-base">
            {confirm.isPending && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
            Pay {preview.data.amount}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={confirm.isPending}
            onClick={() => {
              preview.reset();
              confirm.reset();
            }}
          >
            Cancel
          </Button>
        </>
      )}
      {error !== null && (
        <p role="status" className="text-sm text-destructive">
          {describeApiError(error)}
        </p>
      )}
    </div>
  );
}
