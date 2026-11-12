"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api/client";
import { fetchCheck, previewFix, type FixPreviewInput, type ProjectCheck } from "@/lib/api/project-check";

export function projectCheckQueryKey(userId: string, projectId: string) {
  return ["project-check", userId, projectId] as const;
}

/**
 * The server's free health check of the saved blueprint. staleTime is 0, so opening the Check tab
 * asks again. An Accept asks again too (see useAcceptEdit), because it changed the blueprint.
 */
export function useProjectCheck(userId: string, projectId: string, enabled: boolean) {
  return useQuery<ProjectCheck>({
    queryKey: projectCheckQueryKey(userId, projectId),
    queryFn: ({ signal }) => fetchCheck(projectId, signal),
    enabled,
    staleTime: 0,
  });
}

/** Answers that mean the check on screen is out of date. */
const STALE_CHECK_CODES = new Set(["revision_conflict", "nothing_to_fix", "issues_not_found"]);

/**
 * Step one of Check and fix: the model runs and the result comes back as a preview. Nothing is
 * saved and no credits are taken. Accept and Reject are useAcceptEdit and useRejectEdit. When the
 * server says the check is out of date, the project and the check are asked for again.
 */
export function usePreviewFix(userId: string, projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: FixPreviewInput) => previewFix(projectId, input),
    onError: async (error) => {
      if (error instanceof ApiError && STALE_CHECK_CODES.has(error.code)) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["project", userId, projectId] }),
          queryClient.invalidateQueries({ queryKey: projectCheckQueryKey(userId, projectId) }),
        ]);
      }
    },
  });
}
