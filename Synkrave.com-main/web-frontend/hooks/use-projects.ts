"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchProjects, updateProjectStatus, type ProjectStatus, type ProjectSummary } from "@/lib/api/projects";

/**
 * The person's projects for one tab. staleTime is 0 so the list is asked for again every time the
 * screen is shown: edits made elsewhere then show up here.
 */
export function useProjects(userId: string, status: ProjectStatus) {
  return useQuery<ProjectSummary[]>({
    queryKey: ["projects", userId, status],
    queryFn: ({ signal }) => fetchProjects(status, signal),
    staleTime: 0,
  });
}

/** Archive or restore one project, then ask for both tabs again. Never retried automatically. */
export function useSetProjectStatus(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: ProjectStatus }) => updateProjectStatus(id, status),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["projects", userId] }),
  });
}
