"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { editProject, fetchEdits, type EditHistoryItem, type EditInput } from "@/lib/api/project-edit";
import { sessionQueryKey } from "@/hooks/use-session";

/** Sends one chat edit. Afterwards the project, the project list, the history and the credits are asked for again. */
export function useEditProject(userId: string, projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: EditInput) => editProject(projectId, input),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["project", userId, projectId] }),
        queryClient.invalidateQueries({ queryKey: ["projects", userId] }),
        queryClient.invalidateQueries({ queryKey: ["project-edits", userId, projectId] }),
        queryClient.invalidateQueries({ queryKey: sessionQueryKey }),
      ]);
    },
  });
}

/** The finished chat edits of one project, oldest first. Only asked for while the History tab is open. */
export function useProjectEdits(userId: string, projectId: string, enabled: boolean) {
  return useQuery<EditHistoryItem[]>({
    queryKey: ["project-edits", userId, projectId],
    queryFn: ({ signal }) => fetchEdits(projectId, signal),
    enabled,
    staleTime: 0,
  });
}
