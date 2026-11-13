"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addAdminAiTopup,
  fetchAdminAiBalance,
  fetchAdminAudit,
  fetchAdminUser,
  grantAdminCredits,
  updateAdminUser,
  type AdminUserChange,
  type AdminUserDetail,
  fetchAdminFailures,
  fetchAdminFeedback,
  fetchAdminStats,
  fetchAdminUsers,
  updateFeedbackStatus,
  type AdminAuditAction,
  type AdminAiBalance,
  type AdminStats,
  type FeedbackStatus,
} from "@/lib/api/admin";

/**
 * The users list, 25 at a time, newest first. "Load more" asks for the next page. staleTime is 0
 * so opening the screen always shows fresh numbers.
 */
export function useAdminUsers(userId: string, search: string) {
  return useInfiniteQuery({
    queryKey: ["admin", "users", userId, search],
    queryFn: ({ pageParam, signal }) => fetchAdminUsers({ query: search, offset: pageParam }, signal),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.hasMore ? allPages.reduce((sum, page) => sum + page.users.length, 0) : undefined,
    staleTime: 0,
  });
}

export function useAdminStats(userId: string) {
  return useQuery<AdminStats>({
    queryKey: ["admin", "stats", userId],
    queryFn: ({ signal }) => fetchAdminStats(signal),
    staleTime: 0,
  });
}

export function useAdminAiBalance(userId: string) {
  return useQuery<AdminAiBalance>({
    queryKey: ["admin", "ai-balance", userId],
    queryFn: ({ signal }) => fetchAdminAiBalance(signal),
    staleTime: 0,
  });
}

/** Records a new top-up as the starting balance, then asks for the balance again. Never retried. */
export function useAddAiTopup(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { amountUsd: number; note?: string }) => addAdminAiTopup(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "ai-balance", userId] }),
  });
}

/** Failed generation runs, newest first, one page per cursor. */
export function useAdminFailures(userId: string) {
  return useInfiniteQuery({
    queryKey: ["admin", "failures", userId],
    queryFn: ({ pageParam, signal }) => fetchAdminFailures(pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    staleTime: 0,
  });
}

/** The feedback inbox for one status, or every status when status is null. */
export function useAdminFeedback(userId: string, status: FeedbackStatus | null) {
  return useInfiniteQuery({
    queryKey: ["admin", "feedback", userId, status],
    queryFn: ({ pageParam, signal }) => fetchAdminFeedback({ status, cursor: pageParam }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    staleTime: 0,
  });
}

/** Moves one message between new, reviewed and archived, then asks for the inbox and the numbers again. Never retried. */
export function useSetFeedbackStatus(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: FeedbackStatus }) => updateFeedbackStatus(id, status),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "feedback", userId] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "stats", userId] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "audit", userId] }),
      ]);
    },
  });
}

/** The audit log, 25 at a time, newest first. */
export function useAdminAudit(userId: string, search: string, action: AdminAuditAction | null) {
  return useInfiniteQuery({
    queryKey: ["admin", "audit", userId, search, action],
    queryFn: ({ pageParam, signal }) => fetchAdminAudit({ query: search, action, offset: pageParam }, signal),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.hasMore ? allPages.reduce((sum, page) => sum + page.entries.length, 0) : undefined,
    staleTime: 0,
  });
}

/** One user's detail. Always asks the server again when the screen opens. */
export function useAdminUser(userId: string, targetId: string) {
  return useQuery<AdminUserDetail>({
    queryKey: ["admin", "user", userId, targetId],
    queryFn: ({ signal }) => fetchAdminUser(targetId, signal),
    staleTime: 0,
  });
}

/** After a change to an account: this user, the list, the numbers and the audit log are all stale. */
async function refreshAfterAccountChange(queryClient: ReturnType<typeof useQueryClient>, userId: string, targetId: string) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["admin", "user", userId, targetId] }),
    queryClient.invalidateQueries({ queryKey: ["admin", "users", userId] }),
    queryClient.invalidateQueries({ queryKey: ["admin", "stats", userId] }),
    queryClient.invalidateQueries({ queryKey: ["admin", "audit", userId] }),
  ]);
}

/** Plan, role or access change with its reason. Never retried: a repeat could be applied twice. */
export function useUpdateAdminUser(userId: string, targetId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ change, reason }: { change: AdminUserChange; reason: string }) =>
      updateAdminUser(targetId, change, reason),
    onSuccess: () => refreshAfterAccountChange(queryClient, userId, targetId),
  });
}

/** Credit grant with its reason. Never retried: a repeat would grant twice. */
export function useGrantAdminCredits(userId: string, targetId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ amount, reason }: { amount: number; reason: string }) =>
      grantAdminCredits(targetId, amount, reason),
    onSuccess: () => refreshAfterAccountChange(queryClient, userId, targetId),
  });
}
