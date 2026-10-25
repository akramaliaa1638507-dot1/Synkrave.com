"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { fetchAdminStats, fetchAdminUsers, type AdminStats } from "@/lib/api/admin";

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
