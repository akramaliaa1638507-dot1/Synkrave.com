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
    /** Previews that were rejected, went stale or expired: the provider cost is ours. Not in costUsd7/30. Missing on an older backend. */
    discardedPreviews?: { last7: number; last30: number; costUsd7: number; costUsd30: number };
    topModels: { model: string; count: number; costUsd: number }[];
  };
  projects: { total: number; new7: number };
  feedback: { total: number; unread: number; averageRating: number };
}

export async function fetchAdminStats(signal?: AbortSignal): Promise<AdminStats> {
  return apiFetch<AdminStats>("/api/admin/stats", { signal });
}

/** Estimated AI provider balance. GET /api/admin/ai-balance (routes/adminStats.ts). Entered by hand, so it is an estimate. */
export interface AdminAiBalance {
  configured: boolean;
  topUpUsd?: number;
  toppedUpAt?: string;
  note?: string | null;
  spentSinceUsd?: number;
  remainingUsd?: number;
  spent7Usd: number;
  dailyRateUsd: number;
  /** Whole days at the 7-day average rate. null when nothing was spent in 7 days. */
  daysLeft?: number | null;
}

export async function fetchAdminAiBalance(signal?: AbortSignal): Promise<AdminAiBalance> {
  return apiFetch<AdminAiBalance>("/api/admin/ai-balance", { signal });
}

export async function addAdminAiTopup(input: { amountUsd: number; note?: string }): Promise<void> {
  await apiFetch<unknown>("/api/admin/ai-balance", { method: "POST", body: input });
}

/** Failed generation runs. GET /api/admin/failures?cursor= (routes/adminFailures.ts), newest first. */
export interface AdminFailure {
  id: string;
  createdAt: string;
  /** null when the user has since deleted their account. */
  userEmail: string | null;
  tier: string;
  templateId: string | null;
  model: string | null;
  runCost: number;
  errorMessage: string | null;
  /** The admin-only reason saved by the backend. null for runs that failed before it was saved. */
  errorDetail: string | null;
}

export interface AdminFailuresPage {
  failures: AdminFailure[];
  counts: { last24h: number; last7d: number };
  /** Pass back as the cursor for the next page. null when there are no more. */
  nextCursor: string | null;
}

export async function fetchAdminFailures(cursor: string | null, signal?: AbortSignal): Promise<AdminFailuresPage> {
  const query = cursor === null ? "" : `?cursor=${encodeURIComponent(cursor)}`;
  return apiFetch<AdminFailuresPage>(`/api/admin/failures${query}`, { signal });
}

/** Feedback inbox. GET /api/admin/feedback and PATCH /api/admin/feedback/:id (routes/admin.ts). */
export type FeedbackStatus = "new" | "reviewed" | "archived";

export interface AdminFeedbackRow {
  id: string;
  userId: string | null;
  /** The sender's email. null once the sender has deleted their account. */
  userEmail: string | null;
  tierAtSubmission: Tier;
  rating: number;
  comment: string | null;
  status: FeedbackStatus;
  createdAt: string;
}

export interface AdminFeedbackPage {
  feedback: AdminFeedbackRow[];
  nextCursor: string | null;
}

export const ADMIN_FEEDBACK_PAGE_SIZE = 25;

export async function fetchAdminFeedback(
  params: { status: FeedbackStatus | null; cursor: string | null },
  signal?: AbortSignal,
): Promise<AdminFeedbackPage> {
  const search = new URLSearchParams();
  if (params.status !== null) search.set("status", params.status);
  if (params.cursor !== null) search.set("cursor", params.cursor);
  search.set("limit", String(ADMIN_FEEDBACK_PAGE_SIZE));
  return apiFetch<AdminFeedbackPage>(`/api/admin/feedback?${search.toString()}`, { signal });
}

export async function updateFeedbackStatus(id: string, status: FeedbackStatus): Promise<void> {
  await apiFetch<unknown>(`/api/admin/feedback/${encodeURIComponent(id)}`, { method: "PATCH", body: { status } });
}

/** The audit log of every admin change. GET /api/admin/audit (routes/admin.ts), newest first. */
export type AdminAuditAction = "user.update" | "credits.grant" | "feedback.status";

export interface AdminAuditEntry {
  id: string;
  actorEmail: string;
  /** A plain string: the server may record actions this list does not know. */
  action: string;
  targetUserId: string | null;
  targetEmail: string | null;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  reason: string | null;
  createdAt: string;
}

export interface AdminAuditList {
  entries: AdminAuditEntry[];
  total: number;
  hasMore: boolean;
}

export const ADMIN_AUDIT_PAGE_SIZE = 25;

export async function fetchAdminAudit(
  params: { query: string; action: AdminAuditAction | null; offset: number },
  signal?: AbortSignal,
): Promise<AdminAuditList> {
  const search = new URLSearchParams();
  if (params.query !== "") search.set("query", params.query);
  if (params.action !== null) search.set("action", params.action);
  if (params.offset > 0) search.set("offset", String(params.offset));
  search.set("limit", String(ADMIN_AUDIT_PAGE_SIZE));
  return apiFetch<AdminAuditList>(`/api/admin/audit?${search.toString()}`, { signal });
}

/** One user with usage, subscription and the last admin actions. GET /api/admin/users/:id. */
export interface AdminRecentAction {
  id: string;
  actorEmail: string;
  action: string;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  reason: string | null;
  createdAt: string;
}

export interface AdminUserDetail {
  user: AdminUserRow & {
    emailVerifiedAt: string | null;
    hasPassword: boolean;
    hasGoogle: boolean;
  };
  usage: { projects: number; generations: number; creditBalance: number };
  subscription: {
    status: string;
    tier: Tier;
    billingInterval: string;
    cancelled: boolean;
    renewsAt: string | null;
    endsAt: string | null;
  } | null;
  recentActions: AdminRecentAction[];
}

/** Same limits as the server (routes/admin.ts). The server checks them again. */
export const ADMIN_GRANT_MAX = 500;
export const ADMIN_REASON_MIN = 3;
export const ADMIN_REASON_MAX = 300;

/** What an admin can change on one account. The server refuses your own account. */
export interface AdminUserChange {
  tier?: Tier;
  role?: Role;
  disabled?: boolean;
}

export interface AdminGrantResult {
  granted: number;
  creditBalance: number;
}

export async function fetchAdminUser(id: string, signal?: AbortSignal): Promise<AdminUserDetail> {
  return apiFetch<AdminUserDetail>(`/api/admin/users/${encodeURIComponent(id)}`, { signal });
}

/** PATCH /api/admin/users/:id. The reason is required and goes into the audit log. */
export async function updateAdminUser(id: string, change: AdminUserChange, reason: string): Promise<void> {
  await apiFetch<unknown>(`/api/admin/users/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: { ...change, reason },
  });
}

/** POST /api/admin/users/:id/credits. Whole credits, 1 to ADMIN_GRANT_MAX. Cannot be undone here. */
export async function grantAdminCredits(id: string, amount: number, reason: string): Promise<AdminGrantResult> {
  return apiFetch<AdminGrantResult>(`/api/admin/users/${encodeURIComponent(id)}/credits`, {
    method: "POST",
    body: { amount, reason },
  });
}
