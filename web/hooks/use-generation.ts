"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { sessionQueryKey } from "@/hooks/use-session";
import { ApiError, isTransient } from "@/lib/api/client";
import {
  describeGenerationError,
  fetchGenerationStatus,
  startGeneration,
  type StartGenerationInput,
} from "@/lib/api/generation";
import type { BlueprintKind } from "@/lib/api/templates";

/**
 * One generation at a time: start it, then ask for the answer every couple of seconds. The same
 * rules as Test 6 on the diagnostics page: give up after 6 minutes, and a failed run has already
 * been refunded by the server. Credits shown in the header are refreshed after the start and after
 * the end, because the server spends and refunds them.
 *
 * There is no cancel: the server has no cancel route. Leaving the page stops the waiting, not the run.
 */
export type GenerationState =
  | { phase: "idle" }
  | { phase: "starting" }
  | { phase: "running"; generationId: string }
  | { phase: "failed"; message: string; generationId?: string }
  | { phase: "completed"; generationId: string; kind: BlueprintKind | null; usable: boolean };

const GIVE_UP_AFTER_MS = 6 * 60 * 1000;
const MAX_POLL_FAILURES = 3;
const MIN_POLL_MS = 1000;
const MAX_POLL_MS = 10_000;
const TIMEOUT_MESSAGE =
  "This is taking longer than expected. If it does not finish, your credit is returned automatically after about 10 minutes.";

/** Resolves after ms, or at once when the signal aborts. The caller checks signal.aborted. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener("abort", finish, { once: true });
  });
}

/** A blip in the connection, or the status limiter saying wait, is worth another try. */
function canKeepPolling(error: unknown): boolean {
  return isTransient(error) || (error instanceof ApiError && error.status === 429);
}

async function waitForOutcome(generationId: string, pollAfterMs: number, signal: AbortSignal): Promise<GenerationState> {
  const interval = Math.min(Math.max(pollAfterMs, MIN_POLL_MS), MAX_POLL_MS);
  const deadline = Date.now() + GIVE_UP_AFTER_MS;
  let failures = 0;

  while (!signal.aborted) {
    await sleep(interval, signal);
    if (signal.aborted) break;
    try {
      const status = await fetchGenerationStatus(generationId, signal);
      failures = 0;
      if (status.status === "completed") {
        return { phase: "completed", generationId, kind: status.kind ?? null, usable: status.usable };
      }
      if (status.status === "failed") {
        return { phase: "failed", message: status.message, generationId };
      }
    } catch (error) {
      if (signal.aborted) break;
      failures += 1;
      if (!canKeepPolling(error) || failures >= MAX_POLL_FAILURES) {
        return { phase: "failed", message: describeGenerationError(error), generationId };
      }
    }
    if (Date.now() >= deadline) {
      return { phase: "failed", message: TIMEOUT_MESSAGE, generationId };
    }
  }
  return { phase: "idle" };
}

export function useGeneration() {
  const queryClient = useQueryClient();
  const [state, setState] = useState<GenerationState>({ phase: "idle" });
  const controllerRef = useRef<AbortController | null>(null);

  // Leaving the screen stops the waiting. It never touches state after that.
  useEffect(() => {
    const holder = controllerRef;
    return () => {
      holder.current?.abort();
    };
  }, []);

  const refreshCredits = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: sessionQueryKey });
  }, [queryClient]);

  const start = useCallback(
    async (input: StartGenerationInput) => {
      if (controllerRef.current !== null) return;
      const controller = new AbortController();
      controllerRef.current = controller;
      const { signal } = controller;
      setState({ phase: "starting" });
      try {
        const started = await startGeneration(input, signal);
        if (signal.aborted) return;
        refreshCredits();
        setState({ phase: "running", generationId: started.generationId });
        const outcome = await waitForOutcome(started.generationId, started.pollAfterMs, signal);
        if (signal.aborted) return;
        refreshCredits();
        setState(outcome);
      } catch (error) {
        if (signal.aborted) return;
        refreshCredits();
        setState({ phase: "failed", message: describeGenerationError(error) });
      } finally {
        if (controllerRef.current === controller) controllerRef.current = null;
      }
    },
    [refreshCredits],
  );

  const reset = useCallback(() => {
    if (controllerRef.current === null) setState({ phase: "idle" });
  }, []);

  const isBusy = state.phase === "starting" || state.phase === "running";

  return { state, start, reset, isBusy };
}
