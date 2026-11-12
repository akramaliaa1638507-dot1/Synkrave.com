"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useDebounced } from "@/hooks/use-debounced";
import { ApiError } from "@/lib/api/client";
import {
  acceptEdit,
  estimateEdit,
  fetchEdits,
  previewEdit,
  rejectEdit,
  type EditEstimate,
  type EditHistoryItem,
  type EditInput,
} from "@/lib/api/project-edit";
import { projectCheckQueryKey } from "@/hooks/use-project-check";
import { sessionQueryKey } from "@/hooks/use-session";

const ESTIMATE_PAUSE_MS = 700;

/**
 * The most the typed change could cost, asked for after a pause in typing. No model call on the
 * server. A failure is not shown: the preview step gives the real answer.
 */
export function useEditEstimate(userId: string, projectId: string, instruction: string, enabled: boolean) {
  const pause = useDebounced(instruction.trim(), ESTIMATE_PAUSE_MS);
  return useQuery<EditEstimate>({
    queryKey: ["edit-estimate", userId, projectId, pause],
    queryFn: ({ signal }) => estimateEdit(projectId, pause, signal),
    enabled: enabled && pause !== "",
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

/** True when the server says the project moved to a newer version since the person last loaded it. */
function isRevisionConflict(error: unknown): boolean {
  return error instanceof ApiError && error.code === "revision_conflict";
}

/**
 * Step one of a chat edit: the model runs and the result comes back as a preview. Nothing is saved
 * and no credits are taken. After a version conflict the project is asked for again, so the next
 * try starts from the newest version.
 */
export function usePreviewEdit(userId: string, projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: EditInput) => previewEdit(projectId, input),
    onError: async (error) => {
      if (isRevisionConflict(error)) {
        await queryClient.invalidateQueries({ queryKey: ["project", userId, projectId] });
      }
    },
  });
}

/**
 * Step two: Accept. The server saves the change and takes the credits. Afterwards the project, the
 * project list, the history, the health check and the credits are asked for again. The same hook
 * accepts the previews made by Check and fix.
 */
export function useAcceptEdit(userId: string, projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (proposalId: string) => acceptEdit(proposalId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["project", userId, projectId] }),
        queryClient.invalidateQueries({ queryKey: ["projects", userId] }),
        queryClient.invalidateQueries({ queryKey: ["project-edits", userId, projectId] }),
        queryClient.invalidateQueries({ queryKey: projectCheckQueryKey(userId, projectId) }),
        queryClient.invalidateQueries({ queryKey: sessionQueryKey }),
      ]);
    },
    onError: async (error) => {
      if (isRevisionConflict(error)) {
        await queryClient.invalidateQueries({ queryKey: ["project", userId, projectId] });
      }
    },
  });
}

/** Reject: drops the preview. Nothing was saved or charged, so nothing is asked for again. */
export function useRejectEdit() {
  return useMutation({ mutationFn: (proposalId: string) => rejectEdit(proposalId) });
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
