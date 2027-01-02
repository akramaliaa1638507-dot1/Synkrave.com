"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { cancelSubscription, fetchSubscription } from "@/lib/api/billing";
import { describeApiError } from "@/lib/api/describe-error";

/** Cancel button beside Manage plan. Shown only when there is a running Paddle subscription. */
export function CancelPlan() {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const state = useQuery({ queryKey: ["billing-subscription"], queryFn: ({ signal }) => fetchSubscription(signal) });
  const cancel = useMutation({
    mutationFn: cancelSubscription,
    onSuccess: async () => {
      setOpen(false);
      await client.invalidateQueries({ queryKey: ["billing-subscription"] });
    },
  });

  if (state.data?.canCancel !== true) {
    const endsAt = state.data?.endsAt;
    return endsAt ? <p className="text-sm text-muted-foreground">Ends {new Date(endsAt).toLocaleDateString()}</p> : null;
  }

  return (
    <>
      <Button variant="outline" className="h-11 text-destructive hover:text-destructive" onClick={() => setOpen(true)}>
        Cancel plan
      </Button>
      <Sheet open={open} onOpenChange={setOpen} title="Cancel your subscription?">
        <p className="text-sm text-muted-foreground">
          Your plan stays active until the end of the period you already paid for, then it will not renew.
        </p>
        {cancel.isError && <p className="text-sm text-destructive">{describeApiError(cancel.error)}</p>}
        <Button variant="destructive" className="h-12 shrink-0" disabled={cancel.isPending} onClick={() => cancel.mutate()}>
          {cancel.isPending ? "Cancelling…" : "Yes, cancel"}
        </Button>
        <Button variant="outline" className="h-12 shrink-0" onClick={() => setOpen(false)}>
          Keep my plan
        </Button>
      </Sheet>
    </>
  );
}
