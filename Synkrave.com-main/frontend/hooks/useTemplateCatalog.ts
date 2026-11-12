import { useCallback, useEffect, useState } from "react";
import { api, userFacingMessage, type TemplateCatalog } from "@/lib/api";

/**
 * Loads the template catalog for the signed-in user from the server.
 * The server decides which templates are locked. This hook only carries the answer.
 *
 *   const { status, catalog, error, reload } = useTemplateCatalog();
 */

export type TemplateCatalogStatus = "loading" | "ready" | "error";

export interface UseTemplateCatalog {
  status: TemplateCatalogStatus;
  catalog: TemplateCatalog | null;
  /** Safe to show to a person. Set when status is "error". */
  error: string | null;
  reload: () => void;
}

export function useTemplateCatalog(): UseTemplateCatalog {
  const [status, setStatus] = useState<TemplateCatalogStatus>("loading");
  const [catalog, setCatalog] = useState<TemplateCatalog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setStatus("loading");
    setError(null);

    api
      .getTemplates({ signal: controller.signal })
      .then((next) => {
        if (controller.signal.aborted) {
          return;
        }
        setCatalog(next);
        setStatus("ready");
      })
      .catch((failure: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setError(userFacingMessage(failure, "Couldn't load your templates."));
        setStatus("error");
      });

    return () => controller.abort();
  }, [attempt]);

  const reload = useCallback(() => setAttempt((current) => current + 1), []);

  return { status, catalog, error, reload };
}
