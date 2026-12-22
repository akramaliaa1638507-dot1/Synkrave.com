import { useCallback, useEffect, useState } from "react";
import { api, type ModelCatalog, type ModelDefinition } from "@/lib/api";

export type ModelCatalogStatus = "loading" | "ready" | "error";

export interface UseModelCatalog {
  status: ModelCatalogStatus;
  models: ModelCatalog["models"];
  error: string | null;
  reload: () => void;
}

const FALLBACK_MODELS: readonly ModelDefinition[] = [
  { id: "claude-fable-5.2", label: "Claude Fable 5.2", provider: "fable", status: "active", recommended: false },
  { id: "claude-opus-5.6", label: "Claude Opus 5.6", provider: "anthropic", status: "active", recommended: true },
  { id: "claude-sonnet-5.6", label: "Claude Sonnet 5.6", provider: "anthropic", status: "active", recommended: false },
  { id: "claude-haiku-5.5", label: "Claude Haiku 5.5", provider: "anthropic", status: "active", recommended: false },
];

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
        if (next && next.models && next.models.length > 0) {
          setModels(next.models);
        } else {
          setModels([...FALLBACK_MODELS]);
        }
        setStatus("ready");
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setModels([...FALLBACK_MODELS]);
        setError(null);
        setStatus("ready");
      });
    return () => controller.abort();
  }, [attempt]);

  const reload = useCallback(() => setAttempt((c) => c + 1), []);
  return { status, models, error, reload };
}
