import { Platform } from "react-native";
import { z } from "zod";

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

export interface GenerateInput {
  templateId?: string;
  prompt?: string;
  model?: string;
}

export interface TemplateDomain {
  id: string;
  label: string;
}

export interface Template {
  id: string;
  title: string;
  summary: string;
  description?: string;
  icon: string;
  domain: string;
  promptMode: "structured" | "freeform";
  tags: string[];
  locked: boolean;
}

export interface TemplateCatalog {
  domains: TemplateDomain[];
  templates: Template[];
}

export interface ModelDefinition {
  id: string;
  label: string;
  provider: "anthropic" | "google" | "openai" | "fable";
  status: "active" | "coming_soon";
  recommended: boolean;
}

export interface ModelCatalog {
  models: ModelDefinition[];
}

export type UserRole = "user" | "admin";
export type MembershipTier = "free" | "starter" | "growth";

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

export interface AuthUser {
  id: string;
  email: string;
  displayName: string | null;
  role: UserRole;
  tier: MembershipTier;
  emailVerifiedAt: string | null;
  createdAt: string;
  plan: Plan;
}

export interface AuthSession {
  token: string;
  expiresAt: string;
  user: AuthUser;
}

export interface BlueprintView {
  app_name: string;
  entities: unknown[];
  apis: unknown[];
  pages: unknown[];
  user_flows: unknown[];
}

export interface GenerateResult {
  usable: boolean;
  blueprint: BlueprintView;
}

export interface ErrorDetail {
  path: string;
  message: string;
}

/**
 * Every error the server sends back has the shape
 *   { "error": { "code": string, "message": string, "details"?: [...], "id"?: string } }
 * ApiError carries that through to callers so they can branch on `.code` / `.status`
 * instead of parsing message strings.
 */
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

export function userFacingMessage(error: unknown, fallback = "Something went wrong. Please try again."): string {
  if (isApiError(error)) return error.message;
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return fallback;
}

/**
 * On web, this app is always served from the same origin as the API (via the
 * `/api/:path*` rewrite in vercel.json), so it must ALWAYS use relative paths —
 * never an absolute URL — regardless of what EXPO_PUBLIC_DOMAIN happens to be
 * set to in the build environment. EXPO_PUBLIC_DOMAIN is inlined at build time
 * by Expo and is meant for the native Expo Go path (see scripts/build.js), which
 * has no "origin" of its own and genuinely needs an absolute URL. Letting it leak
 * into the web build silently hardcodes a cross-origin endpoint that bypasses the
 * rewrite entirely.
 */
function resolveApiBaseUrl(rawDomain: string | undefined): string {
  if (Platform.OS === "web") {
    return "";
  }

  const domain = (rawDomain ?? "").trim();
  if (domain === "") {
    return "";
  }
  return /^https?:\/\//i.test(domain) ? domain.replace(/\/+$/, "") : `https://${domain}`;
}

const API_URL = resolveApiBaseUrl(process.env.EXPO_PUBLIC_DOMAIN);

let authToken: string | null = null;

/** Called by the session layer whenever the signed-in token changes. */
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

  const options: RequestInit = {
    method: config.method,
    headers,
    signal: config.signal,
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
    throw new ApiError(0, "network_error", "Couldn't reach the server. Check your connection and try again.");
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
      // Body wasn't JSON (or was empty) — keep the generic status-based message.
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

export const api = {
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

  async loginWithGoogle(idToken: string, options: CallOptions = {}): Promise<AuthSession> {
    return request({
      ...options,
      method: "POST",
      path: "/api/auth/google",
      body: { token: idToken },
      parse: (data: any) => {
        if (!data || !data.token) {
          throw new Error("Invalid response: Missing token");
        }
        return {
          token: data.token,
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
      },
    });
  },
};
