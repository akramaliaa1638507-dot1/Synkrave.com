"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchTemplates, type TemplateCatalog } from "@/lib/api/templates";

/**
 * The template catalog for the signed-in person. The server decides which templates are locked,
 * so the key carries the user id: a different account never sees another account's answer.
 */
export function useTemplates(userId: string) {
  return useQuery<TemplateCatalog>({
    queryKey: ["templates", userId],
    queryFn: ({ signal }) => fetchTemplates(signal),
    staleTime: 60_000,
  });
}
