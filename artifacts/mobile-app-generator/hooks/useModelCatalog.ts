import { useCallback, useEffect, useState } from "react";
import { api, userFacingMessage, type ModelCatalog } from "@/lib/api";

export type ModelCatalogStatus = "loading" | "ready" | "error";

export interface UseModelCatalog {
  status: ModelCatalogStatus;
  models: ModelCatalog["models"];
  error: string | null;
  reload: () => void;
}

export function useModelCatalog(): UseModelCatalog {
  const [status, setStatus] = useState<ModelCatalogStatus>("loading");
  const [models, setModels] = useState<ModelCatalog["models"]>([]);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setStatus("loading");
    api
      .getModels({ signal: controller.signal })
      .then((next) => {
        if (controller.signal.aborted) return;
        setModels(next.models);
        setStatus("ready");
      })
      .catch((failure: unknown) => {
        if (controller.signal.aborted) return;
        setError(userFacingMessage(failure, "Couldn't load models."));
        setStatus("error");
      });
    return () => controller.abort();
  }, [attempt]);

  const reload = useCallback(() => setAttempt((c) => c + 1), []);
  return { status, models, error, reload };
}
