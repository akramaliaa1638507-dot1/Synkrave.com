"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { sessionQueryKey } from "@/hooks/use-session";
import { ApiError, isTransient } from "@/lib/api/client";
import {
  describeGenerationError,
  fetchGenerationStatus,
  startGeneration,
  type StartGenerationInput,
} from "@/lib/api/generation";
import { createProjectFromGeneration } from "@/lib/api/projects";
import type { BlueprintKind } from "@/lib/api/templates";

/**
 * One generation at a time: start it, then ask for the answer every couple of seconds. The same
 * rules as the old diagnostics page had: give up after 6 minutes, and a failed run has already
 * been refunded by the server. Credits shown in the header are refreshed after the start and after
 * the end, because the server spends and refunds them.
 *
 * When the run finishes with a usable blueprint, it is saved as a project (POST /api/projects) and
 * the person is taken to that project's page. If saving fails the state stays "completed" with
 * projectId null, and retrySave tries again (the server does not create a second project).
 *
 * There is no cancel: the server has no cancel route. Leaving the page stops the waiting, not the run.
 */
export type GenerationState =
  | { phase: "idle" }
  | { phase: "starting" }
  | { phase: "running"; generationId: string }
  | { phase: "saving"; generationId: string }
  | { phase: "failed"; message: string; generationId?: string; code?: string }
  | { phase: "completed"; generationId: string; kind: BlueprintKind | null; usable: boolean; projectId: string | null };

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
        return { phase: "completed", generationId, kind: status.kind ?? null, usable: status.usable, projectId: null };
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
  const router = useRouter();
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

  /**
   * Saves the finished run as a project and opens it. A blueprint that failed the server's checks is
   * not saved. On a failure the state stays "completed" with projectId null so the panel can offer
   * another try.
   */
  const saveAndOpen = useCallback(
    async (outcome: Extract<GenerationState, { phase: "completed" }>, signal: AbortSignal) => {
      if (!outcome.usable) {
        setState(outcome);
        return;
      }
      setState({ phase: "saving", generationId: outcome.generationId });
      try {
        const project = await createProjectFromGeneration(outcome.generationId, signal);
        if (signal.aborted) return;
        void queryClient.invalidateQueries({ queryKey: ["projects"] });
        setState({ ...outcome, projectId: project.id });
        router.push(`/project/${encodeURIComponent(project.id)}`);
      } catch {
        if (signal.aborted) return;
        setState(outcome);
      }
    },
    [queryClient, router],
  );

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
        if (outcome.phase === "completed") {
          await saveAndOpen(outcome, signal);
        } else {
          setState(outcome);
        }
      } catch (error) {
        if (signal.aborted) return;
        refreshCredits();
        setState({ phase: "failed", message: describeGenerationError(error), code: error instanceof ApiError ? error.code : undefined });
      } finally {
        if (controllerRef.current === controller) controllerRef.current = null;
      }
    },
    [refreshCredits, saveAndOpen],
  );

  /** Tries again to save a finished run whose project could not be saved. */
  const retrySave = useCallback(async () => {
    if (controllerRef.current !== null || state.phase !== "completed") return;
    const controller = new AbortController();
    controllerRef.current = controller;
    try {
      await saveAndOpen(state, controller.signal);
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
    }
  }, [saveAndOpen, state]);

  const reset = useCallback(() => {
    if (controllerRef.current === null) setState({ phase: "idle" });
  }, []);

  const isBusy = state.phase === "starting" || state.phase === "running" || state.phase === "saving";

  return { state, start, retrySave, reset, isBusy };
}
