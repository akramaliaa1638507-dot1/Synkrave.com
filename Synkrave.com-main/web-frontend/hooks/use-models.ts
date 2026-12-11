"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchModels, type ModelCatalog } from "@/lib/api/models";

/**
 * The model list for the picker. It does not depend on who is signed in and changes rarely, so it
 * is kept for five minutes. If the request fails the picker is simply not shown and the server
 * uses its own default model (the old app's made-up fallback list is not carried over).
 */
export function useModels() {
  return useQuery<ModelCatalog>({
    queryKey: ["models"],
    queryFn: ({ signal }) => fetchModels(signal),
    staleTime: 5 * 60_000,
  });
}
