import { useCallback, useEffect, useRef, useState } from "react";
import { api, isApiError, isUnauthenticated, userFacingMessage, type EditHistoryItem } from "@/lib/api";

/**
 * A project's chat history, for the edit panel.
 *
 *   const history = useEditHistory({ projectId, enabled: canEdit, refreshKey: state.revision });
 *   history.items        // finished edits, oldest first
 *   history.loadOlder()  // loads the next older page, if history.hasMore
 *
 * - Loads the newest page when the project opens, and again whenever `refreshKey` changes
 *   (pass the project's revision, so a saved edit shows up straight away).
 * - A refresh replaces the list with the newest page; older pages are loaded again on demand.
 * - Nothing is fetched while `enabled` is false or there is no project.
 * - A failed load keeps what is already on screen and sets `error`. Sign-outs and cancelled
 *   requests are silent.
 */

const PAGE_SIZE = 30;

export interface UseEditHistoryOptions {
  projectId: string | null;
  /** False for plans that can't chat-edit: nothing is fetched. */
  enabled: boolean;
  /** Changes whenever the project changes (its revision), which triggers a reload. */
  refreshKey: number | null;
}

export interface UseEditHistory {
  items: EditHistoryItem[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  loadOlder: () => Promise<void>;
  reload: () => void;
}

function isSilent(error: unknown): boolean {
  return (isApiError(error) && error.code === "aborted") || isUnauthenticated(error);
}

export function useEditHistory({ projectId, enabled, refreshKey }: UseEditHistoryOptions): UseEditHistory {
  const [items, setItems] = useState<EditHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const runRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const itemsRef = useRef<EditHistoryItem[]>([]);
  itemsRef.current = items;

  useEffect(() => {
    runRef.current += 1;
    const runId = runRef.current;
    abortRef.current?.abort();
    abortRef.current = null;

    if (!enabled || projectId === null) {
      setItems([]);
      setHasMore(false);
      setLoading(false);
      setLoadingMore(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setLoadingMore(false);

    api.projects
      .edits(projectId, { limit: PAGE_SIZE }, { signal: controller.signal })
      .then((result) => {
        if (runId !== runRef.current) return;
        setItems(result.edits);
        setHasMore(result.hasMore);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (runId !== runRef.current || isSilent(caught)) return;
        setError(userFacingMessage(caught, "Couldn't load the edit history."));
      })
      .finally(() => {
        if (runId !== runRef.current) return;
        setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [projectId, enabled, refreshKey, reloadTick]);

  const loadOlder = useCallback(async () => {
    const current = itemsRef.current;
    const oldest = current[0];
    if (!enabled || projectId === null || oldest === undefined || loadingMore || loading) {
      return;
    }
    const runId = runRef.current;
    setLoadingMore(true);
    try {
      const result = await api.projects.edits(projectId, { limit: PAGE_SIZE, before: oldest.createdAt });
      if (runId !== runRef.current) return;
      setItems((existing) => {
        const known = new Set(existing.map((item) => item.id));
        return [...result.edits.filter((item) => !known.has(item.id)), ...existing];
      });
      setHasMore(result.hasMore);
      setError(null);
    } catch (caught) {
      if (runId !== runRef.current || isSilent(caught)) return;
      setError(userFacingMessage(caught, "Couldn't load older edits."));
    } finally {
      if (runId === runRef.current) {
        setLoadingMore(false);
      }
    }
  }, [enabled, projectId, loading, loadingMore]);

  const reload = useCallback(() => setReloadTick((tick) => tick + 1), []);

  return { items, loading, loadingMore, hasMore, error, loadOlder, reload };
}
