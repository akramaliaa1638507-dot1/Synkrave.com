"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchProject, type ProjectDetail } from "@/lib/api/project-detail";
import { updateProjectStatus } from "@/lib/api/projects";

/**
 * One project and its latest blueprint. staleTime is 0 so the screen asks again every time it is
 * opened: an edit made on another screen then shows up here.
 */
export function useProject(userId: string, projectId: string) {
  return useQuery<ProjectDetail>({
    queryKey: ["project", userId, projectId],
    queryFn: ({ signal }) => fetchProject(projectId, signal),
    staleTime: 0,
  });
}

/** Brings an archived project back, then asks for this project and the list again. Never retried. */
export function useRestoreProject(userId: string, projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => updateProjectStatus(projectId, "active"),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["project", userId, projectId] }),
        queryClient.invalidateQueries({ queryKey: ["projects", userId] }),
      ]);
    },
  });
}
