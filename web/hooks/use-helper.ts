"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchHelperStatus,
  isHelperLimit,
  sendHelperMessage,
  type HelperStatus,
  type HelperTurn,
} from "@/lib/api/helper";

const statusKey = (userId: string) => ["helper", "status", userId] as const;

/**
 * How many free messages are left today. Only asked while the chat is open. It is a hint: if it
 * fails, sending still works and the server decides.
 */
export function useHelperStatus(userId: string, open: boolean) {
  return useQuery<HelperStatus>({
    queryKey: statusKey(userId),
    queryFn: ({ signal }) => fetchHelperStatus(signal),
    enabled: open,
    staleTime: 0,
  });
}

/**
 * Sends one question with the finished turns before it. Never retried (a repeat would use a second
 * free message). The remaining count is written into the status query, so the screen has one
 * source for it: the number in the answer, or 0 when the server says the day's limit is reached.
 */
export function useSendHelperMessage(userId: string) {
  const queryClient = useQueryClient();

  const setRemaining = (remaining: number) => {
    queryClient.setQueryData<HelperStatus>(statusKey(userId), (old) =>
      old === undefined ? old : { ...old, remaining, used: Math.max(old.limit - remaining, 0) },
    );
  };

  return useMutation({
    mutationFn: (input: { message: string; history: HelperTurn[] }) => sendHelperMessage(input),
    onSuccess: (answer) => setRemaining(answer.remaining),
    onError: (error) => {
      if (isHelperLimit(error)) setRemaining(0);
    },
  });
}
