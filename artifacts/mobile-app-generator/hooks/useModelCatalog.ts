import { useCallback, useEffect, useState } from "react";
import { api, userFacingMessage, type ModelCatalog, type ModelDefinition } from "@/lib/api";

export type ModelCatalogStatus = "loading" | "ready" | "error";

export interface UseModelCatalog {
  status: ModelCatalogStatus;
  models: ModelCatalog["models"];
  error: string | null;
  reload: () => void;
}

const FALLBACK_MODELS: readonly ModelDefinition[] = [
  { id: "fable-5-1", label: "Fable 5.1", provider: "fable", status: "active", recommended: true },
  { id: "gemini-3-5-pro", label: "Gemini 3.5 Pro", provider: "google", status: "coming_soon", recommended: false },
  { id: "gpt-6-astra", label: "GPT-6 Astra", provider: "openai", status: "coming_soon", recommended: false }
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
          setModels(FALLBACK_MODELS);
        }
        setStatus("ready");
      })
      .catch((failure: unknown) => {
        if (controller.signal.aborted) return;
        setModels(FALLBACK_MODELS);
        setError(null);
        setStatus("ready");
      });
    return () => controller.abort();
  }, [attempt]);

  const reload = useCallback(() => setAttempt((c) => c + 1), []);
  return { status, models, error, reload };
}
