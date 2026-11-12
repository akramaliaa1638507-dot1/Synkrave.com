import { useCallback, useEffect, useRef, useState } from "react";
import { api, isApiError, isUnauthenticated, userFacingMessage, type BlueprintCheckResult } from "@/lib/api";

/**
 * The free blueprint health check, for the edit panel.
 *
 *   const check = useBlueprintCheck({ projectId, enabled: state.revision !== null });
 *   await check.run();     // asks the server (no AI, no credits)
 *   check.result           // the problems found, or null before the first run
 *   check.result.revision  // compare with the project's current revision: if they differ, the
 *                          // result is out of date and must be run again before fixing
 *
 * - Nothing is fetched until run() is called.
 * - Opening a different project, or `enabled` turning false, clears the result and cancels any
 *   check in flight.
 * - A failed check keeps nothing stale on screen: `error` is set and `result` is cleared by the
 *   next run. Sign-outs and cancelled requests are silent.
 */

export interface UseBlueprintCheckOptions {
  projectId: string | null;
  /** False for blueprints that can't be checked (legacy) or when no project is open. */
  enabled: boolean;
}

export interface UseBlueprintCheck {
  result: BlueprintCheckResult | null;
  loading: boolean;
  error: string | null;
  run: () => Promise<void>;
}

function isSilent(error: unknown): boolean {
  return (isApiError(error) && error.code === "aborted") || isUnauthenticated(error);
}

export function useBlueprintCheck({ projectId, enabled }: UseBlueprintCheckOptions): UseBlueprintCheck {
  const [result, setResult] = useState<BlueprintCheckResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  // A different project (or checking switched off) starts clean.
  useEffect(() => {
    runRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setResult(null);
    setError(null);
    setLoading(false);
    return () => {
      abortRef.current?.abort();
    };
  }, [projectId, enabled]);

  const run = useCallback(async () => {
    if (!enabled || projectId === null) {
      return;
    }
    runRef.current += 1;
    const runId = runRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const next = await api.projects.check(projectId, { signal: controller.signal });
      if (runId !== runRef.current) return;
      setResult(next);
    } catch (caught) {
      if (runId !== runRef.current || isSilent(caught)) return;
      setResult(null);
      setError(userFacingMessage(caught, "Couldn't check the blueprint."));
    } finally {
      if (runId === runRef.current) {
        setLoading(false);
      }
    }
  }, [enabled, projectId]);

  return { result, loading, error, run };
}
