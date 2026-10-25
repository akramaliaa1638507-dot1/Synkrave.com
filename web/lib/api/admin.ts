import { apiFetch } from "@/lib/api/client";
import type { Role, Tier } from "@/lib/api/types";

/**
 * Admin API, written by hand from backend/src/routes/admin.ts and adminStats.ts. Keep in step with
 * them. Every route needs the admin role on the server, which checks it again on each request.
 */
export interface AdminUserRow {
  id: string;
  email: string;
  displayName: string | null;
  role: Role;
  tier: Tier;
  disabledAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AdminUserList {
  users: AdminUserRow[];
  total: number;
  hasMore: boolean;
}

export const ADMIN_USERS_PAGE_SIZE = 25;

export async function fetchAdminUsers(
  params: { query: string; offset: number },
  signal?: AbortSignal,
): Promise<AdminUserList> {
  const search = new URLSearchParams();
  if (params.query !== "") search.set("query", params.query);
  if (params.offset > 0) search.set("offset", String(params.offset));
  search.set("limit", String(ADMIN_USERS_PAGE_SIZE));
  return apiFetch<AdminUserList>(`/api/admin/users?${search.toString()}`, { signal });
}

export interface AdminStats {
  generatedAt: string;
  users: {
    total: number;
    new7: number;
    new30: number;
    active7: number;
    disabled: number;
    byTier: Record<string, number>;
  };
  generations: {
    last7: number;
    last30: number;
    completed30: number;
    failed30: number;
    pending30: number;
    costUsd7: number;
    costUsd30: number;
    topModels: { model: string; count: number; costUsd: number }[];
  };
  projects: { total: number; new7: number };
  feedback: { total: number; unread: number; averageRating: number };
}

export async function fetchAdminStats(signal?: AbortSignal): Promise<AdminStats> {
  return apiFetch<AdminStats>("/api/admin/stats", { signal });
}
