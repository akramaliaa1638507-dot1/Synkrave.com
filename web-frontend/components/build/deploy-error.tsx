"use client";

import { useMutation } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFixActions } from "@/hooks/use-build";
import { fetchDeployErrors } from "@/lib/api/build";
import { describeApiError } from "@/lib/api/describe-error";

/** A deployment failed: show the log, and ask for a fix from it. The fix still needs Accept. */
export function DeployError({
  userId,
  jobId,
  deploymentId,
  onFixAsked,
}: {
  userId: string;
  jobId: string;
  deploymentId: string;
  onFixAsked: () => void;
}) {
  const log = useMutation({ mutationFn: () => fetchDeployErrors(jobId, deploymentId) });
  const { propose } = useFixActions(userId, jobId);
  const error = log.error ?? propose.error;

  const fix = () => {
    const instruction = `The Vercel build failed. Fix the cause. Log:\n${(log.data ?? []).join("\n")}`.slice(0, 1000);
    propose.mutate(instruction, { onSuccess: onFixAsked });
  };

  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-card p-4">
      <p className="text-sm font-medium">The last deploy failed on Vercel.</p>
      {log.data !== undefined && log.data.length > 0 && <pre className="max-h-60 overflow-auto text-xs">{log.data.join("\n")}</pre>}
      {log.data?.length === 0 && <p className="text-sm">Vercel returned no log. Check your Vercel dashboard.</p>}
      {error !== null && (
        <p role="status" className="text-sm text-destructive">
          {describeApiError(error)}
        </p>
      )}
      {(log.data?.length ?? 0) === 0 ? (
        <Button variant="outline" onClick={() => log.mutate()} disabled={log.isPending}>
          {log.isPending && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
          Show the error
        </Button>
      ) : (
        <Button onClick={fix} disabled={propose.isPending || propose.isSuccess}>
          {propose.isPending && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
          {propose.isSuccess ? "Fix requested, see Changes" : "Fix with AI (uses credits)"}
        </Button>
      )}
    </div>
  );
}
