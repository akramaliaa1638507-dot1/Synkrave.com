"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { deployBuildToVercel, fetchBuildDeployment, type ExportExtras } from "@/lib/api/build";
import { ApiError, isTransient } from "@/lib/api/client";
import { describeApiError } from "@/lib/api/describe-error";
import {
  connectVercel,
  deployToVercel,
  disconnectVercel,
  fetchVercelConnection,
  fetchVercelDeployment,
  type VercelConnection,
  type VercelDeployment,
} from "@/lib/api/vercel";

/** One check every 2 seconds. */
const POLL_MS = 2_000;
/** 45 checks is about 90 seconds of waiting. After that the sheet offers "Check again". */
const POLL_BUDGET = 45;
const CHECK_AGAIN_BUDGET = 15;
/** Short network blips while waiting are tried again this many times in a row before giving up. */
const MAX_BLIPS = 3;

/**
 * Preview on Vercel for one project: the saved connection and the deploy. It is used by the project
 * SCREEN, not by the sheet, so a deploy keeps being checked while the sheet is closed.
 *
 *   connection   the saved Vercel connection (null = not connected). Only asked for once the sheet was opened.
 *   deployment   the latest known state of the preview, with its url once there is one
 *   building    waiting for Vercel: queued or building, and we are still checking
 *   stillBuilding  we stopped checking but the build had not finished: offer "Check again"
 *   working      a connect, disconnect or deploy request is running
 *   error        a sentence to show in the sheet. Cleared when the next action starts.
 *
 * Leaving the screen stops the checking.
 */
export function useVercelPreview(userId: string, projectId: string, sheetOpen: boolean, source: "project" | "build" = "project") {
  const queryClient = useQueryClient();
  const connectionKey = ["vercel-connection", userId] as const;
  const [deployment, setDeployment] = useState<VercelDeployment | null>(null);
  /** Builds only: the environment variables the deployed project needs. */
  const [extras, setExtras] = useState<ExportExtras | null>(null);
  /** Checks left. 0 with an unfinished deployment means "stopped waiting". */
  const [budget, setBudget] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const blips = useRef(0);
  /** Builds only: the deployment that failed on Vercel, so its log can be read. */
  const [failedId, setFailedId] = useState<string | null>(null);

  const connection = useQuery<VercelConnection | null>({
    queryKey: connectionKey,
    queryFn: ({ signal }) => fetchVercelConnection(signal),
    enabled: sheetOpen,
    staleTime: 60_000,
  });

  const connect = useMutation({
    mutationFn: (input: { token: string; teamId?: string }) => connectVercel(input),
    onMutate: () => setError(null),
    onSuccess: (saved) => queryClient.setQueryData(connectionKey, saved),
    onError: (failure) => setError(describeApiError(failure)),
  });

  const disconnect = useMutation({
    mutationFn: () => disconnectVercel(),
    onMutate: () => setError(null),
    onSuccess: () => {
      queryClient.setQueryData(connectionKey, null);
      setDeployment(null);
      setBudget(0);
    },
    onError: (failure) => {
      // Already disconnected somewhere else: same end state.
      if (failure instanceof ApiError && failure.code === "connection_not_found") {
        queryClient.setQueryData(connectionKey, null);
        setDeployment(null);
        setBudget(0);
        return;
      }
      setError(describeApiError(failure));
    },
  });

  const deploy = useMutation({
    mutationFn: async (): Promise<VercelDeployment> => {
      if (source === "build") {
        const started = await deployBuildToVercel(projectId);
        setExtras({ envVars: started.envVars, warnings: started.warnings });
        return started.deployment;
      }
      return deployToVercel(projectId);
    },
    onMutate: () => {
      setError(null);
      setFailedId(null);
      setDeployment(null);
      setBudget(0);
      blips.current = 0;
    },
    onSuccess: (started) => {
      setDeployment(started);
      setBudget(POLL_BUDGET);
    },
    onError: async (failure) => {
      setError(describeApiError(failure));
      if (failure instanceof ApiError && (failure.code === "vercel_not_connected" || failure.code === "vercel_token_rejected")) {
        await queryClient.invalidateQueries({ queryKey: connectionKey });
      }
    },
  });

  const failed = deployment !== null && (deployment.state === "error" || deployment.state === "canceled");
  const waiting = deployment !== null && !deployment.ready && !failed;

  // One check, two seconds after the last answer. Every answer (or blip) uses up one check, which
  // changes `budget` and so schedules the next one. A new deployment or leaving the screen cancels it.
  useEffect(() => {
    if (deployment === null || !waiting || budget <= 0) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      (source === "build" ? fetchBuildDeployment : fetchVercelDeployment)(projectId, deployment.deploymentId).then(
        (next) => {
          if (cancelled) return;
          blips.current = 0;
          setDeployment(next);
          setBudget((left) => left - 1);
        },
        (failure: unknown) => {
          if (cancelled) return;
          blips.current += 1;
          if (isTransient(failure) && blips.current < MAX_BLIPS) {
            setBudget((left) => left - 1);
            return;
          }
          // A failed or canceled build arrives as a 422, a rejected token as a 409.
          if (failure instanceof ApiError && failure.code === "vercel_build_failed") setFailedId(deployment.deploymentId);
          setError(describeApiError(failure));
          setDeployment(null);
          setBudget(0);
        },
      );
    }, POLL_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [deployment, waiting, budget, projectId, source]);

  const working = connect.isPending || disconnect.isPending || deploy.isPending;
  const building = waiting && budget > 0;
  const stillBuilding = waiting && budget <= 0;

  const checkAgain = () => {
    if (!stillBuilding) return;
    blips.current = 0;
    setError(null);
    setBudget(CHECK_AGAIN_BUDGET);
  };

  return {
    connection,
    deployment,
    extras,
    failedId,
    failed,
    building,
    stillBuilding,
    working,
    deploying: deploy.isPending,
    connecting: connect.isPending,
    disconnecting: disconnect.isPending,
    error,
    connect: (input: { token: string; teamId?: string }) => connect.mutate(input),
    disconnect: () => disconnect.mutate(),
    deploy: () => deploy.mutate(),
    checkAgain,
  };
}

export type VercelPreview = ReturnType<typeof useVercelPreview>;
