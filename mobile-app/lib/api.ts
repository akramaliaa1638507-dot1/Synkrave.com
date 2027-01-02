import { Platform } from "react-native";
import { createPasskey, getPasskey } from "./passkey";
import { z } from "zod";
import { COOKIE_SESSION, WEB_CLIENT_HEADER } from "./cookieSession";

export interface CallOptions {
  signal?: AbortSignal;
}

export interface LoginInput {
  email: string;
  password?: string;
}

export interface RegisterInput {
  email: string;
  password?: string;
  name?: string;
}

export interface ResetPasswordInput {
  email: string;
  /** The 6-digit code from the email, digits only. */
  code: string;
  newPassword: string;
}

export interface PasswordResetRequestResult {
  message: string;
}

export interface GenerateInput {
  templateId?: string;
  prompt?: string;
  model?: string;
  /**
   * Ask for a category blueprint (website, automation, agent). Leave unset until the app can
   * draw every kind: without it the server returns the original website blueprint.
   */
  schemaVersion?: 2;
}

export interface TemplateDomain {
  id: string;
  label: string;
}

/** Must list the same kinds as BLUEPRINT_KINDS in backend/src/db/schema/blueprint-common.ts (a web test compares them). */
export const BLUEPRINT_KINDS = ["website", "automation", "agent", "app", "website_app", "web_platform"] as const;
export type BlueprintKind = (typeof BLUEPRINT_KINDS)[number];

export interface TemplateCategory {
  id: BlueprintKind;
  label: string;
  summary: string;
  icon: string;
}

export interface Template {
  id: string;
  title: string;
  summary: string;
  description?: string;
  icon: string;
  domain: string;
  /** Which kind of blueprint this template produces. Absent when talking to an older server. */
  category?: BlueprintKind;
  promptMode: "fixed" | "freeform";
  tags: string[];
  locked: boolean;
}

export interface TemplateCatalog {
  /** Absent when talking to an older server. */
  categories?: TemplateCategory[];
  domains: TemplateDomain[];
  templates: Template[];
}

export interface ModelDefinition {
  id: string;
  label: string;
  provider: "anthropic" | "google" | "openai" | "fable";
  status: "active" | "coming_soon";
  recommended: boolean;
  /** True when the model can read pictures. Missing on an older server. */
  supportsImages?: boolean;
}

export interface ModelCatalog {
  models: ModelDefinition[];
}

export type UserRole = "user" | "admin";
export type MembershipTier = "free" | "starter" | "pro" | "elite" | "enterprise";
/** Tiers sellable through self-serve Paddle checkout. Every paid tier, Enterprise included. */
export type SelfServeTier = "starter" | "pro" | "elite" | "enterprise";

export interface PlanLimit {
  kind: "lifetime" | "monthly";
  runs: number;
}

export interface Plan {
  tier: MembershipTier;
  name: string;
  description: string;
  priceUsdMonthly: number;
  priceUsdYearly: number | null;
  limit: PlanLimit;
}

/**
 * Credit wallet summary for paid plans, decided by the server (routes/auth.ts).
 * level: "ok" = plenty left, "low" = 10% or less of the monthly allowance left (show a warning),
 * "exhausted" = nothing left (show the Upgrade button).
 */
export type CreditLevel = "ok" | "low" | "exhausted";

export interface UserCredits {
  remaining: number;
  allotment: number;
  level: CreditLevel;
}

export interface AuthUser {
  id: string;
  email: string;
  displayName: string | null;
  role: UserRole;
  tier: MembershipTier;
  emailVerifiedAt: string | null;
  createdAt: string;
  plan: Plan;
  /** Paid plans only. null on Free; missing when talking to an older server. */
  credits?: UserCredits | null;
}

export interface AuthSession {
  /**
   * Native apps get the session token here. The web app does not: the server keeps the session
   * in an HttpOnly cookie and leaves the token out (see lib/cookieSession.ts).
   */
  token?: string;
  expiresAt: string;
  user: AuthUser;
}

/** The original website blueprint (schema_version 1). It has no `kind`. */
export interface LegacyBlueprintView {
  app_name: string;
  entities: unknown[];
  apis: unknown[];
  pages: unknown[];
  user_flows: unknown[];
}

/**
 * A category blueprint (schema_version 2). Only the fields every kind shares are typed here.
 * Each kind's own collections arrive as loose data and are read defensively
 * (see lib/blueprintSummary.ts).
 */
export interface KindBlueprintView {
  kind: BlueprintKind;
  schema_version: number;
  app_name: string;
  [key: string]: unknown;
}

export type BlueprintView = LegacyBlueprintView | KindBlueprintView;

export interface GenerateResult {
  usable: boolean;
  blueprint: BlueprintView;
  generationId?: string;
  model?: string;
  /** Present only when the request asked for schemaVersion 2. */
  schemaVersion?: 2;
  kind?: BlueprintKind;
}

export interface ErrorDetail {
  path: string;
  message: string;
}

/** A saved, editable copy of a blueprint (backend routes/projects.ts). */
export interface ProjectView {
  id: string;
  name: string;
  description: string | null;
  status: "active" | "archived";
  /** Null for a legacy V1 blueprint, which chat edits can't touch. */
  kind: BlueprintKind | null;
  /** Null for a legacy V1 blueprint. Send it back as baseRevision when editing. */
  revision: number | null;
  blueprint: BlueprintView;
  createdAt: string;
  updatedAt: string;
}

/** One row of the projects list. No blueprint body, so the list stays small. */
export interface ProjectSummary {
  id: string;
  name: string;
  status: "active" | "archived";
  kind: BlueprintKind | null;
  revision: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateProjectInput {
  name?: string;
  status?: "active" | "archived";
}

export interface CreateProjectResult {
  /** False when this generation had already been saved and the existing project came back. */
  created: boolean;
  project: ProjectView;
}

export interface EditProjectInput {
  instruction: string;
  /** The revision the person is looking at. A stale one gets a 409 revision_conflict. */
  baseRevision: number;
  model?: string;
}

export interface EditProjectResult {
  /** False when the AI changed nothing. Nothing was saved and no credits were charged. */
  changed: boolean;
  generationId: string;
  projectId: string;
  kind: BlueprintKind;
  revision: number;
  summary: string;
  applied: number;
  attempts: number;
  creditsCharged: number;
  blueprint: KindBlueprintView;
}

/** One finished chat edit in a project's history (GET /api/projects/:id/edits). */
export interface EditHistoryItem {
  id: string;
  /** What the person asked for. */
  instruction: string;
  /** The AI's one-line summary. Null for older edits and when the AI gave none. */
  summary: string | null;
  model: string | null;
  /** The revision the project reached with this edit. Null for a no-op edit. */
  revision: number | null;
  /** ISO time. Pass the oldest one you have as `before` to load older edits. */
  createdAt: string;
}

export interface EditHistoryResult {
  /** Oldest first within the page. */
  edits: EditHistoryItem[];
  /** True when older edits exist beyond this page. */
  hasMore: boolean;
}

/** One problem found by the free blueprint check (GET /api/projects/:id/check). */
export interface BlueprintHealthIssue {
  /** Stable between runs, for example "page_no_sections:page_about". Send it back to fix just this one. */
  id: string;
  code: string;
  severity: "error" | "warning";
  /** The collection the item lives in ("pages", "steps", ...). Null for whole-blueprint problems. */
  collection: string | null;
  itemId: string | null;
  /** Plain-language description to show the person. */
  message: string;
}

export interface BlueprintCheckResult {
  projectId: string;
  kind: BlueprintKind;
  /** The revision that was checked. Fixing is only allowed against this same revision. */
  revision: number;
  errors: number;
  warnings: number;
  /** Problems found before the list was capped. */
  total: number;
  truncated: boolean;
  /** Errors first, then warnings. */
  issues: BlueprintHealthIssue[];
}

export interface FixProjectInput {
  /** The revision that was checked. A stale one gets a 409 revision_conflict. */
  baseRevision: number;
  /** Optional: fix only these problems (ids from the check). Omit to fix the most serious ones first. */
  issueIds?: string[];
  model?: string;
}

/** The same shape as an edit result, plus the problems this run worked on. */
export interface FixProjectResult extends EditProjectResult {
  issueIds: string[];
}

// ---------------------------------------------------------------------------
// Background generation, kind detection, photo reading, previewed edits and fixes.
// Written by hand from backend/src/routes: generateAsync.ts, detectKind.ts, readImages.ts,
// projectEditPreview.ts and projectFixPreview.ts. Keep in step with them. The web app has the
// same contracts in web-frontend/lib/api/.
// ---------------------------------------------------------------------------

export interface StartGenerationInput {
  templateId: string;
  /** Only for a describe-your-own template. */
  prompt?: string | undefined;
  /** The blueprint category. Null means an older server without categories. */
  kind: BlueprintKind | null;
  model?: string | undefined;
}

export interface StartGenerationResponse {
  success: true;
  generationId: string;
  status: "pending";
  model: string;
  pollAfterMs: number;
}

export type GenerationStatusResponse =
  | { success: true; status: "pending"; generationId: string; createdAt: string }
  | { success: false; status: "failed"; generationId: string; message: string }
  | {
      success: true;
      status: "completed";
      generationId: string;
      model: string;
      /** False when the model answered but the blueprint failed the server's checks. */
      usable: boolean;
      schemaVersion?: 2;
      kind?: BlueprintKind;
      blueprint: BlueprintView;
    };

/** Shorter prompts are not worth asking the server about. Same number as MIN_DETECT_CHARS in the backend. */
export const MIN_DETECT_CHARS = 12;

/** Must equal MAX_IMAGES in backend/src/routes/readImages.ts. */
export const MAX_PHOTOS = 3;

export interface PhotoPayload {
  mediaType: "image/jpeg" | "image/png" | "image/webp";
  /** Base64 only, no data: prefix. */
  data: string;
}

export interface ReadImagesInput {
  images: PhotoPayload[];
  prompt?: string | undefined;
  model?: string | undefined;
}

export interface ReadImagesResult {
  text: string;
  creditsCharged: number;
}

export interface EditEstimate {
  success: true;
  /** The most the edit can cost. The real price is shown with the preview. */
  maxCredits: number;
  balance: number;
  enough: boolean;
}

/** A previewed edit or fix: nothing is saved and no credits are taken until Accept. */
export interface EditPreview {
  success: true;
  /** False when the model found nothing to change: no proposal, no charge. */
  changed: boolean;
  proposalId: string | null;
  projectId: string;
  kind: string;
  baseRevision: number;
  /** The version the project gets if the change is accepted. */
  revision: number;
  summary: string;
  applied: number;
  /** What Accept will take. */
  credits: number;
  /** ISO time after which Accept is refused. Null when there is no proposal. */
  expiresAt: string | null;
  blueprint: unknown;
}

export interface FixPreview extends EditPreview {
  issueIds: string[];
}

export interface EditAccepted {
  success: true;
  /** True when this proposal had already been saved: nothing was saved or charged this time. */
  replayed: boolean;
  generationId: string;
  projectId: string;
  kind: string;
  revision: number;
  summary: string;
  creditsCharged: number;
  blueprint: unknown;
}

export interface EditRejected {
  success: true;
  status: "rejected" | "stale" | "expired";
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ErrorDetail[] | undefined;

  constructor(status: number, code: string, message: string, details?: ErrorDetail[]) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function isUnauthenticated(error: unknown): boolean {
  return isApiError(error) && (error.status === 401 || error.code === "unauthenticated");
}

export function isUpgradeRequired(error: unknown): boolean {
  return isApiError(error) && (error.code === "upgrade_required" || error.code === "plan_limit_exceeded");
}

/** Another tab or device saved a newer revision. Reload the project before editing again. */
export function isRevisionConflict(error: unknown): boolean {
  return isApiError(error) && error.status === 409 && error.code === "revision_conflict";
}

/** The fix had nothing to do: no problems, or the chosen ones are gone. No credits were used. */
export function isNothingToFix(error: unknown): boolean {
  return isApiError(error) && error.status === 409 && (error.code === "nothing_to_fix" || error.code === "issues_not_found");
}

export function userFacingMessage(error: unknown, fallback = "Something went wrong. Please try again."): string {
  if (isApiError(error)) return error.message;
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return fallback;
}

// The backend project on Vercel. Only used as a fallback: native builds (no origin of their own)
// always need it, and web uses it if EXPO_PUBLIC_API_URL doesn't override it.
const BACKEND_URL = "https://synkrave-backend-engine.vercel.app";

/**
 * EXPO_PUBLIC_API_URL (inlined by Expo at build time) may override the backend, but only when it
 * is a bare origin such as https://example.com. A value with a path (for example ending in /api)
 * or the bare Vercel homepage (https://vercel.app) is ignored, so a mistyped variable can never
 * send requests to the wrong place.
 *
 * On web, with no override, this resolves to "" (same origin) rather than the absolute backend
 * URL. `mobile-app/vercel.json` rewrites `/api/:path*` to the backend project, so a relative
 * request never leaves the page's own origin: no cross-origin fetch, no CORS preflight, nothing
 * for a browser to block. Native has no origin of its own, so it always needs the absolute URL.
 */
function resolveApiUrl(): string {
  const fromEnv = (process.env.EXPO_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");
  const isBareOrigin = /^https?:\/\/[^/\s]+$/i.test(fromEnv);
  const isVercelHomepage = /^https?:\/\/(www\.)?vercel\.(app|com)$/i.test(fromEnv);
  if (isBareOrigin && !isVercelHomepage) return fromEnv;
  return Platform.OS === "web" ? "" : BACKEND_URL;
}

const API_URL = resolveApiUrl();

/** Human-readable "which server" for the network-error message below. */
function apiHostForDisplay(): string {
  if (API_URL !== "") return API_URL.replace(/^https?:\/\//i, "");
  if (typeof window !== "undefined" && window.location) return window.location.host;
  return "this site";
}

const API_HOST = apiHostForDisplay();

let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

interface RequestConfig {
  method: string;
  path: string;
  body?: unknown;
  auth?: boolean;
  signal?: AbortSignal;
  parse?: (data: any) => any;
}

async function request<T = any>(config: RequestConfig): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (config.auth && authToken !== null) {
    headers["Authorization"] = `Bearer ${authToken}`;
  }
  if (COOKIE_SESSION) {
    headers[WEB_CLIENT_HEADER] = "web";
  } else if (config.path.startsWith("/api/auth/passkey")) {
    headers[WEB_CLIENT_HEADER] = "native";
  }

  const options: RequestInit = {
    method: config.method,
    headers,
    signal: config.signal,
    // Web: send the HttpOnly session cookie (same address as the page, so this is the default;
    // written out so it never depends on a browser default).
    ...(COOKIE_SESSION ? { credentials: "same-origin" as const } : {}),
  };

  if (config.body !== undefined) {
    options.body = JSON.stringify(config.body);
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL}${config.path}`, options);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError(0, "aborted", "Request was cancelled.");
    }
    // fetch() only rejects when no readable response came back: offline, DNS failure, a request the
    // browser blocked for CORS, or a platform error page (timeout/crash) that carries no CORS headers.
    // The address is in the message so a screenshot shows which server this build is calling.
    console.error("[api] network error", {
      url: `${API_URL}${config.path}`,
      pageOrigin: typeof window !== "undefined" ? window.location?.origin : undefined,
      platform: Platform.OS,
      error,
    });
    throw new ApiError(
      0,
      "network_error",
      `Couldn't reach the server (${API_HOST}). Check your connection and try again.`,
    );
  }

  if (!response.ok) {
    let code = "unknown_error";
    let message = `Request failed with status ${response.status}`;
    let details: ErrorDetail[] | undefined;

    try {
      const data = await response.json();
      if (data && typeof data === "object" && "error" in data) {
        const err = (data as { error: { code?: unknown; message?: unknown; details?: ErrorDetail[] } }).error;
        if (typeof err.code === "string") code = err.code;
        if (typeof err.message === "string") message = err.message;
        details = err.details;
      }
    } catch {
    }

    throw new ApiError(response.status, code, message, details);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  if (text === "") {
    return undefined as T;
  }

  const data = JSON.parse(text);
  return config.parse ? config.parse(data) : (data as T);
}

// ---------------------------------------------------------------------------
// Admin (only reachable when AuthUser.role === "admin"; the backend re-checks
// this on every request, so a non-admin token gets a 403 regardless of the UI)
// ---------------------------------------------------------------------------

export interface AdminUserRow {
  id: string;
  email: string;
  displayName: string | null;
  role: UserRole;
  tier: MembershipTier;
  disabledAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AdminUserListResult {
  users: AdminUserRow[];
  total: number;
  hasMore: boolean;
}

export interface AdminUpdateUserInput {
  tier?: MembershipTier;
  role?: UserRole;
  disabled?: boolean;
  /** Required by the server (3 to 300 characters) and stored in the audit log. */
  reason: string;
}

/** Most credits one admin grant can add. The server enforces the same limit. */
export const ADMIN_GRANT_MAX = 500;

export interface AdminGrantCreditsInput {
  /** Whole credits, 1 to ADMIN_GRANT_MAX. */
  amount: number;
  /** Required by the server (3 to 300 characters) and stored in the audit log. */
  reason: string;
}

export interface AdminGrantCreditsResult {
  granted: number;
  creditBalance: number;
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
    tier: MembershipTier;
    billingInterval: string;
    cancelled: boolean;
    renewsAt: string | null;
    endsAt: string | null;
  } | null;
  recentActions: {
    id: string;
    actorEmail: string;
    action: string;
    beforeState: Record<string, unknown> | null;
    afterState: Record<string, unknown> | null;
    reason: string | null;
    createdAt: string;
  }[];
}

export type FeedbackStatus = "new" | "reviewed" | "archived";

export interface AdminFeedbackRow {
  id: string;
  userId: string | null;
  tierAtSubmission: MembershipTier;
  rating: number;
  comment: string | null;
  status: FeedbackStatus;
  createdAt: string;
}

export interface AdminFeedbackListResult {
  feedback: AdminFeedbackRow[];
  nextCursor: string | null;
}

/** Actions the audit log filter offers. The server may record others, so entries use a plain string. */
export type AdminAuditAction = "user.update" | "credits.grant" | "feedback.status";

export interface AdminAuditEntry {
  id: string;
  actorEmail: string;
  action: string;
  /** Null once the affected account has been deleted, and for actions that target no account. */
  targetUserId: string | null;
  targetEmail: string | null;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  reason: string | null;
  createdAt: string;
}

export interface AdminAuditListResult {
  entries: AdminAuditEntry[];
  total: number;
  hasMore: boolean;
}

/**
 * Usage numbers for the admin stats screen (GET /api/admin/stats). No revenue yet. "active7" counts
 * people whose last sign-in was in the last 7 days, and costs only include generations that
 * recorded one, so both can read low.
 */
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

/** Estimated AI provider balance. GET /api/admin/ai-balance (backend routes/adminStats.ts). Entered by hand, so it is an estimate. */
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

// ---------------------------------------------------------------------------
// Feedback sent by signed-in users (POST /api/feedback). One per user per 24 hours:
// a second one gets ApiError code "feedback_limit" (429).
// ---------------------------------------------------------------------------

/** Longest comment the server accepts. */
export const FEEDBACK_COMMENT_MAX = 2000;

export interface SubmitFeedbackInput {
  /** Whole number, 1 to 5. */
  rating: number;
  /** Optional, up to FEEDBACK_COMMENT_MAX characters. */
  comment?: string;
}

export function isFeedbackLimit(error: unknown): boolean {
  return isApiError(error) && error.code === "feedback_limit";
}

// ---------------------------------------------------------------------------
// Billing (Paddle). checkout() throws ApiError with code
// "billing_not_configured" (503) for any tier/interval whose variant id isn't
// set in the backend yet — see backend/src/routes/billing.ts.
// ---------------------------------------------------------------------------

export type BillingInterval = "month" | "year";

export interface CheckoutResult {
  url: string;
}

export function isBillingNotConfigured(error: unknown): boolean {
  return isApiError(error) && error.code === "billing_not_configured";
}

export interface PasskeyInfo {
  id: string;
  synced: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

export const api = {
  getSubscription(): Promise<{ canCancel: boolean; endsAt: string | null }> {
    return request({ method: "GET", path: "/api/billing/subscription" });
  },

  async cancelSubscription(): Promise<void> {
    await request({ method: "POST", path: "/api/billing/cancel", body: {} });
  },

  async loginWithPasskey(): Promise<AuthSession> {
    const start = await request<{ challengeId: string; options: unknown }>({ method: "POST", path: "/api/auth/passkey/login/options" });
    const response = await getPasskey(start.options);
    return request({ method: "POST", path: "/api/auth/passkey/login/verify", body: { challengeId: start.challengeId, response } });
  },

  async addPasskey(password: string): Promise<void> {
    const start = await request<{ challengeId: string; options: unknown }>({
      method: "POST",
      path: "/api/auth/passkey/register/options",
      auth: true,
      body: password === "" ? {} : { password },
    });
    const response = await createPasskey(start.options);
    await request({ method: "POST", path: "/api/auth/passkey/register/verify", auth: true, body: { challengeId: start.challengeId, response } });
  },

  async listPasskeys(): Promise<PasskeyInfo[]> {
    return request({ method: "GET", path: "/api/auth/passkeys", auth: true, parse: (data: any) => data.passkeys as PasskeyInfo[] });
  },

  async removePasskey(id: string): Promise<void> {
    await request({ method: "DELETE", path: `/api/auth/passkeys/${encodeURIComponent(id)}`, auth: true });
  },

  async login(input: LoginInput): Promise<AuthSession> {
    return request({
      method: "POST",
      path: "/api/auth/login",
      body: input,
    });
  },

  async register(input: RegisterInput): Promise<AuthSession> {
    return request({
      method: "POST",
      path: "/api/auth/register",
      body: input,
    });
  },

  /** Always resolves with a generic message, whether or not the email has an account. */
  async requestPasswordReset(email: string, options: CallOptions = {}): Promise<PasswordResetRequestResult> {
    return request({
      ...options,
      method: "POST",
      path: "/api/auth/forgot-password",
      body: { email },
      parse: (data: any) => ({
        message: typeof data?.message === "string" ? data.message : "If an account exists, a code is on its way.",
      }),
    });
  },

  /** Resolves with nothing on success. Every session on the account is signed out by the server. */
  async resetPassword(input: ResetPasswordInput, options: CallOptions = {}): Promise<void> {
    return request({
      ...options,
      method: "POST",
      path: "/api/auth/reset-password",
      body: { email: input.email, code: input.code, newPassword: input.newPassword },
    });
  },

  async loginWithGoogle(idToken: string, options: CallOptions = {}): Promise<AuthSession> {
    return request({
      ...options,
      method: "POST",
      path: "/api/auth/google",
      body: { token: idToken },
      parse: (data: any) => {
        if (!data || !data.user || (!COOKIE_SESSION && !data.token)) {
          throw new Error("Invalid response: Missing token");
        }
        return {
          token: typeof data.token === "string" ? data.token : undefined,
          expiresAt: data.expiresAt || new Date(Date.now() + 86400000).toISOString(),
          user: data.user,
        } as AuthSession;
      },
    });
  },

  async logout(options: CallOptions = {}): Promise<void> {
    return request({
      ...options,
      method: "POST",
      path: "/api/auth/logout",
      auth: true,
    });
  },

  async logoutAll(options: CallOptions = {}): Promise<void> {
    return request({
      ...options,
      method: "POST",
      path: "/api/auth/logout-all",
      auth: true,
    });
  },

  /**
   * Permanently deletes the signed-in account. `password` is required by the server only
   * if the account has a password credential — a Google-only account can omit it. If a
   * password-holding account omits it, the server throws ApiError("password_required"),
   * which the caller should catch and ask the person to re-enter it.
   */
  async deleteAccount(password?: string, options: CallOptions = {}): Promise<void> {
    return request({
      ...options,
      method: "DELETE",
      path: "/api/auth/me",
      auth: true,
      body: password ? { password } : undefined,
    });
  },

  async me(options: CallOptions = {}): Promise<AuthUser> {
    return request({
      ...options,
      method: "GET",
      path: "/api/auth/me",
      auth: true,
      parse: (data: any) => data.user,
    });
  },

  async getTemplates(options: CallOptions = {}): Promise<TemplateCatalog> {
    return request({
      ...options,
      method: "GET",
      path: "/api/templates",
      auth: true,
    });
  },

  async getModels(options: CallOptions = {}): Promise<ModelCatalog> {
    return request({
      ...options,
      method: "GET",
      path: "/api/models",
      auth: true,
    });
  },

  async generate(input: GenerateInput, options: CallOptions = {}): Promise<GenerateResult> {
    return request({
      ...options,
      method: "POST",
      path: "/api/generate",
      auth: true,
      body: {
        templateId: input.templateId,
        prompt: input.prompt,
        model: input.model,
        schemaVersion: input.schemaVersion,
      },
    });
  },

  /** Sends feedback. Throws ApiError "feedback_limit" (429) if this person already sent some in the last 24 hours. */
  /** Starts a generation that runs in the background. Answers at once. Then poll generationStatus. */
  async startGeneration(input: StartGenerationInput, options: CallOptions = {}): Promise<StartGenerationResponse> {
    return request({
      ...options,
      method: "POST",
      path: "/api/generate/start",
      auth: true,
      body: {
        templateId: input.templateId,
        ...(input.prompt !== undefined ? { prompt: input.prompt } : {}),
        ...(input.model !== undefined ? { model: input.model } : {}),
        ...(input.kind !== null ? { schemaVersion: 2 } : {}),
      },
    });
  },

  /** pending, failed (the credit is already refunded) or completed with the blueprint. */
  async generationStatus(generationId: string, options: CallOptions = {}): Promise<GenerationStatusResponse> {
    return request({
      ...options,
      method: "GET",
      path: `/api/generate/${encodeURIComponent(generationId)}/status`,
      auth: true,
    });
  },

  /** What a prompt looks like, asked before Generate. Free, no AI. Null means "not sure, ask the person". */
  async detectKind(prompt: string, options: CallOptions = {}): Promise<BlueprintKind | null> {
    return request({
      ...options,
      method: "POST",
      path: "/api/generate/detect-kind",
      auth: true,
      body: { prompt },
      parse: (data: any) =>
        typeof data?.kind === "string" && (BLUEPRINT_KINDS as readonly string[]).includes(data.kind)
          ? (data.kind as BlueprintKind)
          : null,
    });
  },

  /** Reads photos into text. Paid plans only. It spends credits. The server does not keep the pictures. */
  async readImages(input: ReadImagesInput, options: CallOptions = {}): Promise<ReadImagesResult> {
    return request({
      ...options,
      method: "POST",
      path: "/api/generate/read-images",
      auth: true,
      body: {
        images: input.images,
        ...(input.prompt !== undefined && input.prompt.trim() !== "" ? { prompt: input.prompt.trim() } : {}),
        ...(input.model !== undefined ? { model: input.model } : {}),
      },
      parse: (data: any) => ({
        text: typeof data?.text === "string" ? data.text : "",
        creditsCharged: typeof data?.creditsCharged === "number" ? data.creditsCharged : 0,
      }),
    });
  },

  /** Saves a previewed edit or fix and takes its credits. */
  async acceptEdit(proposalId: string, options: CallOptions = {}): Promise<EditAccepted> {
    return request({
      ...options,
      method: "POST",
      path: `/api/edit-proposals/${encodeURIComponent(proposalId)}/accept`,
      auth: true,
    });
  },

  /** Drops a previewed edit or fix. Nothing was saved and nothing was charged. */
  async rejectEdit(proposalId: string, options: CallOptions = {}): Promise<EditRejected> {
    return request({
      ...options,
      method: "POST",
      path: `/api/edit-proposals/${encodeURIComponent(proposalId)}/reject`,
      auth: true,
    });
  },

  async submitFeedback(input: SubmitFeedbackInput, options: CallOptions = {}): Promise<void> {
    return request({
      ...options,
      method: "POST",
      path: "/api/feedback",
      auth: true,
      body: {
        rating: input.rating,
        ...(input.comment ? { comment: input.comment } : {}),
      },
    });
  },

  projects: {
    /** Saves a finished generation as a project. Safe to call twice: the same project comes back. */
    async create(generationId: string, name?: string, options: CallOptions = {}): Promise<CreateProjectResult> {
      return request({
        ...options,
        method: "POST",
        path: "/api/projects",
        auth: true,
        body: { generationId, ...(name ? { name } : {}) },
        parse: (data: any) => ({ created: data.created === true, project: data.project }) as CreateProjectResult,
      });
    },

    /** Newest first, up to 100. Defaults to active projects. */
    async list(status: "active" | "archived" = "active", options: CallOptions = {}): Promise<ProjectSummary[]> {
      return request({
        ...options,
        method: "GET",
        path: `/api/projects?status=${status}`,
        auth: true,
        parse: (data: any) => (Array.isArray(data?.projects) ? data.projects : []) as ProjectSummary[],
      });
    },

    /** Rename, archive or restore. Archived projects can't be edited by chat until restored. */
    async update(projectId: string, input: UpdateProjectInput, options: CallOptions = {}): Promise<ProjectView> {
      return request({
        ...options,
        method: "PATCH",
        path: `/api/projects/${encodeURIComponent(projectId)}`,
        auth: true,
        body: input,
        parse: (data: any) => data.project as ProjectView,
      });
    },

    async get(projectId: string, options: CallOptions = {}): Promise<ProjectView> {
      return request({
        ...options,
        method: "GET",
        path: `/api/projects/${encodeURIComponent(projectId)}`,
        auth: true,
        parse: (data: any) => data.project as ProjectView,
      });
    },

    /**
     * Chat edit. Paid plans only (403 upgrade_required otherwise). Throws ApiError with
     * code revision_conflict (409) when baseRevision is stale, plan_limit_reached (403)
     * when credits run short, and edit_* (422/502) when the AI couldn't make the change.
     */
    async edit(projectId: string, input: EditProjectInput, options: CallOptions = {}): Promise<EditProjectResult> {
      return request({
        ...options,
        method: "POST",
        path: `/api/projects/${encodeURIComponent(projectId)}/edit`,
        auth: true,
        body: {
          instruction: input.instruction,
          baseRevision: input.baseRevision,
          ...(input.model ? { model: input.model } : {}),
        },
      });
    },

    /**
     * Free health check of a project's blueprint. No AI, no credits, every plan. Throws ApiError
     * with code legacy_blueprint_not_editable / blueprint_invalid (422) for blueprints that can't
     * be checked.
     */
    /** The most a chat edit can cost, before the model runs. */
    async estimateEdit(projectId: string, instruction: string, options: CallOptions = {}): Promise<EditEstimate> {
      return request({
        ...options,
        method: "POST",
        path: `/api/projects/${encodeURIComponent(projectId)}/edit/estimate`,
        auth: true,
        body: { instruction },
      });
    },

    /** Runs a chat edit and shows the result. Nothing is saved or charged until api.acceptEdit. */
    async previewEdit(projectId: string, input: EditProjectInput, options: CallOptions = {}): Promise<EditPreview> {
      return request({
        ...options,
        method: "POST",
        path: `/api/projects/${encodeURIComponent(projectId)}/edit/preview`,
        auth: true,
        body: {
          instruction: input.instruction,
          baseRevision: input.baseRevision,
          ...(input.model !== undefined ? { model: input.model } : {}),
        },
      });
    },

    /** Runs a fix and shows the result. Accept or reject it through api.acceptEdit / api.rejectEdit. */
    async previewFix(projectId: string, input: FixProjectInput, options: CallOptions = {}): Promise<FixPreview> {
      return request({
        ...options,
        method: "POST",
        path: `/api/projects/${encodeURIComponent(projectId)}/fix/preview`,
        auth: true,
        body: {
          baseRevision: input.baseRevision,
          ...(input.issueIds !== undefined ? { issueIds: input.issueIds } : {}),
          ...(input.model !== undefined ? { model: input.model } : {}),
        },
      });
    },

    async check(projectId: string, options: CallOptions = {}): Promise<BlueprintCheckResult> {
      return request({
        ...options,
        method: "GET",
        path: `/api/projects/${encodeURIComponent(projectId)}/check`,
        auth: true,
        parse: (data: any) =>
          ({
            projectId: data.projectId,
            kind: data.kind,
            revision: data.revision,
            errors: Number(data.errors ?? 0),
            warnings: Number(data.warnings ?? 0),
            total: Number(data.total ?? 0),
            truncated: data.truncated === true,
            issues: Array.isArray(data?.issues) ? data.issues : [],
          }) as BlueprintCheckResult,
      });
    },

    /**
     * Fixes problems found by check() with the AI. Paid plans only (403 upgrade_required). Costs
     * credits like a chat edit. Throws ApiError with revision_conflict (409) when baseRevision is
     * stale, nothing_to_fix / issues_not_found (409, nothing charged), plan_limit_reached (403).
     */
    async fix(projectId: string, input: FixProjectInput, options: CallOptions = {}): Promise<FixProjectResult> {
      return request({
        ...options,
        method: "POST",
        path: `/api/projects/${encodeURIComponent(projectId)}/fix`,
        auth: true,
        body: {
          baseRevision: input.baseRevision,
          ...(input.issueIds && input.issueIds.length > 0 ? { issueIds: input.issueIds } : {}),
          ...(input.model ? { model: input.model } : {}),
        },
      });
    },

    /**
     * Chat history of one project: its finished chat edits, oldest first. Pass `before`
     * (the oldest createdAt already loaded) to get the page of older edits.
     */
    async edits(
      projectId: string,
      params: { limit?: number; before?: string } = {},
      options: CallOptions = {},
    ): Promise<EditHistoryResult> {
      const search = new URLSearchParams();
      if (params.limit) search.set("limit", String(params.limit));
      if (params.before) search.set("before", params.before);
      const qs = search.toString();
      return request({
        ...options,
        method: "GET",
        path: `/api/projects/${encodeURIComponent(projectId)}/edits${qs ? `?${qs}` : ""}`,
        auth: true,
        parse: (data: any) =>
          ({
            edits: Array.isArray(data?.edits) ? data.edits : [],
            hasMore: data?.hasMore === true,
          }) as EditHistoryResult,
      });
    },
  },

  admin: {
    async listUsers(
      params: { query?: string; offset?: number; limit?: number } = {},
      options: CallOptions = {},
    ): Promise<AdminUserListResult> {
      const search = new URLSearchParams();
      if (params.query) search.set("query", params.query);
      if (params.offset) search.set("offset", String(params.offset));
      if (params.limit) search.set("limit", String(params.limit));
      const qs = search.toString();
      return request({
        ...options,
        method: "GET",
        path: `/api/admin/users${qs ? `?${qs}` : ""}`,
        auth: true,
      });
    },

    async getUser(id: string, options: CallOptions = {}): Promise<AdminUserDetail> {
      return request({
        ...options,
        method: "GET",
        path: `/api/admin/users/${id}`,
        auth: true,
      });
    },

    async updateUser(
      id: string,
      input: AdminUpdateUserInput,
      options: CallOptions = {},
    ): Promise<{ user: AdminUserRow }> {
      return request({
        ...options,
        method: "PATCH",
        path: `/api/admin/users/${id}`,
        auth: true,
        body: input,
      });
    },

    /** Grants credits to another user. Server refuses your own account and amounts above ADMIN_GRANT_MAX. */
    async grantCredits(
      id: string,
      input: AdminGrantCreditsInput,
      options: CallOptions = {},
    ): Promise<AdminGrantCreditsResult> {
      return request({
        ...options,
        method: "POST",
        path: `/api/admin/users/${id}/credits`,
        auth: true,
        body: input,
      });
    },

    async listFeedback(
      params: { status?: FeedbackStatus; cursor?: string; limit?: number } = {},
      options: CallOptions = {},
    ): Promise<AdminFeedbackListResult> {
      const search = new URLSearchParams();
      if (params.status) search.set("status", params.status);
      if (params.cursor) search.set("cursor", params.cursor);
      if (params.limit) search.set("limit", String(params.limit));
      const qs = search.toString();
      return request({
        ...options,
        method: "GET",
        path: `/api/admin/feedback${qs ? `?${qs}` : ""}`,
        auth: true,
      });
    },

    async updateFeedbackStatus(
      id: string,
      status: FeedbackStatus,
      options: CallOptions = {},
    ): Promise<{ feedback: AdminFeedbackRow }> {
      return request({
        ...options,
        method: "PATCH",
        path: `/api/admin/feedback/${id}`,
        auth: true,
        body: { status },
      });
    },

    /** The audit log, newest first. `query` matches the admin's email, the affected user's email or the reason text. */
    async listAudit(
      params: { query?: string; action?: AdminAuditAction; offset?: number; limit?: number } = {},
      options: CallOptions = {},
    ): Promise<AdminAuditListResult> {
      const search = new URLSearchParams();
      if (params.query) search.set("query", params.query);
      if (params.action) search.set("action", params.action);
      if (params.offset) search.set("offset", String(params.offset));
      if (params.limit) search.set("limit", String(params.limit));
      const qs = search.toString();
      return request({
        ...options,
        method: "GET",
        path: `/api/admin/audit${qs ? `?${qs}` : ""}`,
        auth: true,
      });
    },

    /** Usage numbers: users, generations over the last 30 days, projects and feedback. */
    async getStats(options: CallOptions = {}): Promise<AdminStats> {
      return request({
        ...options,
        method: "GET",
        path: "/api/admin/stats",
        auth: true,
      });
    },

    /** The estimated balance on the AI provider: the last entered top-up minus the cost recorded since. */
    async getAiBalance(options: CallOptions = {}): Promise<AdminAiBalance> {
      return request({
        ...options,
        method: "GET",
        path: "/api/admin/ai-balance",
        auth: true,
      });
    },

    /** Enters what the admin now has on the AI provider. Resets the estimate to this amount. */
    async addAiTopup(input: { amountUsd: number; note?: string }, options: CallOptions = {}): Promise<void> {
      await request<unknown>({
        ...options,
        method: "POST",
        path: "/api/admin/ai-balance",
        auth: true,
        body: input,
      });
    },
  },

  billing: {
    /** Price and extra credits of moving up, before anything is charged. */
    async previewUpgrade(tier: "pro" | "elite", options: CallOptions = {}): Promise<{ amount: string; credits: number }> {
      return request({ ...options, method: "POST", path: "/api/billing/change/preview", auth: true, body: { tier } });
    },

    async confirmUpgrade(tier: "pro" | "elite", options: CallOptions = {}): Promise<{ success: true }> {
      return request({ ...options, method: "POST", path: "/api/billing/change", auth: true, body: { tier } });
    },

    /** Public — safe to call before sign-in (e.g. a marketing pricing page). */
    async getPlans(options: CallOptions = {}): Promise<{ plans: Plan[] }> {
      return request({
        ...options,
        method: "GET",
        path: "/api/billing/plans",
      });
    },

    /**
     * Throws ApiError("billing_not_configured") while Paddle approval is
     * pending. Callers should catch that specific code and show a friendly
     * "coming soon" message rather than a generic error toast.
     */
    async checkout(
      tier: SelfServeTier,
      interval: BillingInterval = "month",
      options: CallOptions = {},
    ): Promise<CheckoutResult> {
      return request({
        ...options,
        method: "POST",
        path: "/api/billing/checkout",
        auth: true,
        body: { tier, interval },
      });
    },
  },
};
