import { Platform } from "react-native";
import { z } from "zod";

/**
 * Synkrave API client. The only file in the app that talks to the backend.
 *
 * Contract this file mirrors (backend routes that are deployed today):
 *   POST /api/auth/register     { email, password, displayName? }  -> { token, expiresAt, user }
 *   POST /api/auth/login        { email, password }                -> { token, expiresAt, user }
 *   POST /api/auth/logout       (Bearer)                           -> 204
 *   POST /api/auth/logout-all   (Bearer)                           -> 204
 *   GET  /api/auth/me           (Bearer)                           -> { user }
 *   GET  /api/templates         (Bearer)                           -> { plan, domains, templates }
 *   POST /api/generate          (Bearer) { templateId?, prompt? }  -> blueprint
 *
 * Every error from the server has the shape
 *   { "error": { "code", "message", "details"?, "id"? } }
 * and is turned into an ApiError here, so screens never parse error bodies themselves.
 *
 * Rules:
 * - Responses are validated at runtime. If the server sends something unexpected, the call
 *   fails with code "invalid_response" instead of putting bad data into the UI.
 *   Unknown extra fields are ignored, so the backend can add fields without breaking the app.
 * - The token is only ever sent in the Authorization header. Cookies are never sent.
 * - Request bodies are built field by field. The backend rejects unknown keys.
 * - Storage is not this file's job. The session layer supplies the token through
 *   `configureApi({ getToken, onUnauthorized })`.
 *
 * Server address:
 * - EXPO_PUBLIC_API_URL, for example https://api.example.com (no trailing slash needed).
 *   This is a public address, never a secret.
 * - Empty means "same origin" (relative /api/... paths), which only works on the web build
 *   when the API is served from the same domain. Native builds always need the address.
 * - If the web app and the API are on different domains, the API's CORS_ORIGINS setting
 *   must include the web app's origin.
 */

/* -------------------------------------------------------------------------- */
/* Types and response schemas                                                 */
/* -------------------------------------------------------------------------- */

export const MEMBERSHIP_TIERS = ["free", "starter", "growth"] as const;
export type MembershipTier = (typeof MEMBERSHIP_TIERS)[number];

const tierSchema = z.enum(MEMBERSHIP_TIERS);

const planSchema = z.object({
  tier: tierSchema,
  name: z.string(),
  description: z.string(),
  priceUsdMonthly: z.number(),
  priceUsdYearly: z.number().nullable(),
  limit: z.object({
    kind: z.enum(["lifetime", "monthly"]),
    runs: z.number(),
  }),
});

const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  displayName: z.string().nullable(),
  role: z.enum(["user", "admin"]),
  tier: tierSchema,
  emailVerifiedAt: z.string().nullable(),
  createdAt: z.string(),
  plan: planSchema,
});

const sessionSchema = z.object({
  token: z.string().min(1),
  expiresAt: z.string(),
  user: userSchema,
});

const meSchema = z.object({ user: userSchema });

const domainSchema = z.object({ id: z.string(), label: z.string() });

const templateSchema = z.object({
  id: z.string(),
  title: z.string(),
  summary: z.string(),
  domain: z.string(),
  tags: z.array(z.string()),
  minTier: tierSchema,
  promptMode: z.enum(["fixed", "freeform"]),
  icon: z.string(),
  locked: z.boolean(),
});

const catalogSchema = z.object({
  plan: planSchema,
  domains: z.array(domainSchema),
  templates: z.array(templateSchema),
});

const blueprintSchema = z
  .object({
    app_name: z.string(),
    entities: z.array(z.unknown()).default([]),
    apis: z.array(z.unknown()).default([]),
    pages: z.array(z.unknown()).default([]),
    user_flows: z.array(z.unknown()).default([]),
  })
  .passthrough();

// The generate route may answer with the blueprint itself (current behavior) or with an
// envelope that adds the usable flag and the generation id. Both are accepted.
const generateEnvelopeSchema = z.object({
  blueprint: blueprintSchema,
  usable: z.boolean().optional(),
  generationId: z.string().nullable().optional(),
  warnings: z.array(z.string()).optional(),
});

const serverErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
    id: z.string().optional(),
  }),
});

export type Plan = z.infer<typeof planSchema>;
export type AuthUser = z.infer<typeof userSchema>;
export type AuthSession = z.infer<typeof sessionSchema>;
export type TemplateDomain = z.infer<typeof domainSchema>;
export type Template = z.infer<typeof templateSchema>;
export type TemplateCatalog = z.infer<typeof catalogSchema>;
export type BlueprintView = z.infer<typeof blueprintSchema>;

export interface GenerateResult {
  blueprint: BlueprintView;
  /**
   * True when the blueprint has at least one entity. This is the same rule the server uses.
   * When false, treat the run as failed: show a retry message and do not present the result as a success.
   */
  usable: boolean;
  generationId: string | null;
  warnings: string[];
}

export interface RegisterInput {
  email: string;
  password: string;
  displayName?: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface GenerateInput {
  /** A template id from the catalog. */
  templateId?: string;
  /** Required for freeform templates. For fixed templates the server uses its own prompt. */
  prompt?: string;
}

export interface CallOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

/* -------------------------------------------------------------------------- */
/* Errors                                                                     */
/* -------------------------------------------------------------------------- */

export interface ApiErrorDetail {
  path: string;
  message: string;
}

/**
 * Codes sent by the server: unauthenticated, invalid_credentials, account_locked, email_taken,
 * weak_password, invalid_request, invalid_json, payload_too_large, forbidden, not_found,
 * internal_error, plus template_locked and quota_exceeded once the generate route enforces plans.
 * Codes created here: network_error, timeout, aborted, invalid_response, http_error, config_error.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ApiErrorDetail[];
  readonly retryAfterSeconds: number | null;
  readonly errorId: string | null;

  constructor(
    status: number,
    code: string,
    message: string,
    extra: { details?: ApiErrorDetail[]; retryAfterSeconds?: number | null; errorId?: string | null } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = extra.details ?? [];
    this.retryAfterSeconds = extra.retryAfterSeconds ?? null;
    this.errorId = extra.errorId ?? null;
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}

export function isUnauthenticated(value: unknown): boolean {
  return isApiError(value) && value.status === 401 && value.code === "unauthenticated";
}

/** True when the person needs a higher plan (or has used up their runs) to do what they asked. */
export function isUpgradeRequired(value: unknown): boolean {
  return isApiError(value) && (value.code === "template_locked" || value.code === "quota_exceeded");
}

/** A message that is safe to show to a person. */
export function userFacingMessage(error: unknown, fallback = "Something went wrong. Please try again."): string {
  if (!isApiError(error)) {
    return fallback;
  }
  if (error.code === "account_locked" && error.retryAfterSeconds !== null) {
    const minutes = Math.max(1, Math.ceil(error.retryAfterSeconds / 60));
    return `Too many failed attempts. Try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`;
  }
  return error.message || fallback;
}

/* -------------------------------------------------------------------------- */
/* Configuration                                                              */
/* -------------------------------------------------------------------------- */

export interface ApiConfig {
  /** Overrides EXPO_PUBLIC_API_URL. Mostly for tests. */
  baseUrl?: string;
  getToken?: () => string | null | Promise<string | null>;
  /** Called once when the server says the session is no longer valid. */
  onUnauthorized?: () => void | Promise<void>;
}

const DEFAULT_TIMEOUT_MS = 30_000;
const GENERATE_TIMEOUT_MS = 120_000;

let config: ApiConfig = {};
let unauthorizedInFlight = false;

export function configureApi(next: ApiConfig): void {
  config = { ...config, ...next };
}

function resolveBaseUrl(): string {
  const raw = (config.baseUrl ?? process.env.EXPO_PUBLIC_API_URL ?? "").trim();
  return raw.replace(/\/+$/, "");
}

function buildUrl(path: string): string {
  const base = resolveBaseUrl();

  if (base === "") {
    if (Platform.OS !== "web") {
      throw new ApiError(0, "config_error", "This build is missing its server address.");
    }
    return path;
  }

  if (!/^https?:\/\//i.test(base)) {
    throw new ApiError(0, "config_error", "The server address is not valid.");
  }
  return `${base}${path}`;
}

/* -------------------------------------------------------------------------- */
/* Request pipeline                                                           */
/* -------------------------------------------------------------------------- */

interface RequestOptions<T> extends CallOptions {
  method: "GET" | "POST";
  path: string;
  body?: Record<string, unknown>;
  auth?: boolean;
  parse: (json: unknown, status: number) => T;
}

function parseRetryAfter(value: string | null): number | null {
  if (value === null) {
    return null;
  }
  const seconds = Number.parseInt(value, 10);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A function call, so TypeScript re-reads the flag after awaits instead of trusting an earlier check. */
function isAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true;
}

async function readToken(): Promise<string | null> {
  if (config.getToken === undefined) {
    return null;
  }
  return (await config.getToken()) ?? null;
}

async function notifyUnauthorized(): Promise<void> {
  if (unauthorizedInFlight || config.onUnauthorized === undefined) {
    return;
  }
  unauthorizedInFlight = true;
  try {
    await config.onUnauthorized();
  } finally {
    unauthorizedInFlight = false;
  }
}

function errorFromResponse(response: Response, text: string): ApiError {
  const retryAfterSeconds = parseRetryAfter(response.headers.get("retry-after"));

  let json: unknown;
  try {
    json = text === "" ? undefined : JSON.parse(text);
  } catch {
    json = undefined;
  }

  const parsed = serverErrorSchema.safeParse(json);
  if (parsed.success) {
    const { code, message, details, id } = parsed.data.error;
    return new ApiError(response.status, code, message, {
      details: details ?? [],
      retryAfterSeconds,
      errorId: id ?? null,
    });
  }

  const message =
    response.status >= 500
      ? "The server had a problem. Please try again in a moment."
      : "The request could not be completed.";
  return new ApiError(response.status, "http_error", message, { retryAfterSeconds });
}

async function request<T>(options: RequestOptions<T>): Promise<T> {
  const url = buildUrl(options.path);

  let token: string | null = null;
  if (options.auth === true) {
    token = await readToken();
    if (token === null || token === "") {
      throw new ApiError(401, "unauthenticated", "Please sign in to continue.");
    }
  }

  if (isAborted(options.signal)) {
    throw new ApiError(0, "aborted", "The request was cancelled.");
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const forwardAbort = () => controller.abort();
  options.signal?.addEventListener("abort", forwardAbort, { once: true });

  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (token !== null) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  let response: Response;
  let text: string;

  try {
    response = await fetch(url, {
      method: options.method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: "omit",
      signal: controller.signal,
    });
    text = await response.text();
  } catch {
    if (timedOut) {
      throw new ApiError(0, "timeout", "The request took too long. Please try again.");
    }
    if (isAborted(options.signal)) {
      throw new ApiError(0, "aborted", "The request was cancelled.");
    }
    throw new ApiError(0, "network_error", "Can't reach Synkrave. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", forwardAbort);
  }

  if (!response.ok) {
    const error = errorFromResponse(response, text);
    if (options.auth === true && isUnauthenticated(error)) {
      await notifyUnauthorized();
    }
    throw error;
  }

  if (text.trim() === "") {
    return options.parse(undefined, response.status);
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("json")) {
    const looksLikePage = text.trimStart().startsWith("<");
    throw new ApiError(
      response.status,
      "invalid_response",
      looksLikePage
        ? "The app reached a web page instead of the Synkrave API. The server address may be wrong."
        : "The server sent an unexpected response.",
    );
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ApiError(response.status, "invalid_response", "The server sent an unreadable response.");
  }

  return options.parse(json, response.status);
}

/** Builds a parser that checks a response against a schema and reports paths only, never values. */
function expectShape<S extends z.ZodTypeAny>(schema: S): (json: unknown, status: number) => z.output<S> {
  return (json, status) => {
    const result = schema.safeParse(json);
    if (!result.success) {
      throw new ApiError(status, "invalid_response", "The server sent an unexpected response.", {
        details: result.error.issues.slice(0, 10).map((issue) => ({
          path: issue.path.map(String).join("."),
          message: issue.message,
        })),
      });
    }
    return result.data as z.output<S>;
  };
}

function expectNoContent(): void {
  return undefined;
}

function toGenerateResult(json: unknown, status: number): GenerateResult {
  if (isRecord(json) && "blueprint" in json) {
    const envelope = expectShape(generateEnvelopeSchema)(json, status);
    return {
      blueprint: envelope.blueprint,
      usable: envelope.usable ?? envelope.blueprint.entities.length > 0,
      generationId: envelope.generationId ?? null,
      warnings: envelope.warnings ?? [],
    };
  }

  const blueprint = expectShape(blueprintSchema)(json, status);
  return {
    blueprint,
    usable: blueprint.entities.length > 0,
    generationId: null,
    warnings: [],
  };
}

/* -------------------------------------------------------------------------- */
/* Public API                                                                 */
/* -------------------------------------------------------------------------- */

export const api = {
  register(input: RegisterInput, options: CallOptions = {}): Promise<AuthSession> {
    const displayName = input.displayName?.trim();
    return request({
      ...options,
      method: "POST",
      path: "/api/auth/register",
      body: {
        email: input.email.trim().toLowerCase(),
        password: input.password,
        ...(displayName ? { displayName } : {}),
      },
      parse: expectShape(sessionSchema),
    });
  },

  login(input: LoginInput, options: CallOptions = {}): Promise<AuthSession> {
    return request({
      ...options,
      method: "POST",
      path: "/api/auth/login",
      body: { email: input.email.trim().toLowerCase(), password: input.password },
      parse: expectShape(sessionSchema),
    });
  },

  logout(options: CallOptions = {}): Promise<void> {
    return request({
      ...options,
      method: "POST",
      path: "/api/auth/logout",
      auth: true,
      parse: expectNoContent,
    });
  },

  logoutAll(options: CallOptions = {}): Promise<void> {
    return request({
      ...options,
      method: "POST",
      path: "/api/auth/logout-all",
      auth: true,
      parse: expectNoContent,
    });
  },

  async me(options: CallOptions = {}): Promise<AuthUser> {
    const result = await request({
      ...options,
      method: "GET",
      path: "/api/auth/me",
      auth: true,
      parse: expectShape(meSchema),
    });
    return result.user;
  },

  getTemplates(options: CallOptions = {}): Promise<TemplateCatalog> {
    return request({
      ...options,
      method: "GET",
      path: "/api/templates",
      auth: true,
      parse: expectShape(catalogSchema),
    });
  },

  generate(input: GenerateInput, options: CallOptions = {}): Promise<GenerateResult> {
    const templateId = input.templateId?.trim();
    const prompt = input.prompt?.trim();

    if (!templateId && !prompt) {
      return Promise.reject(new ApiError(400, "invalid_request", "Enter a prompt or choose a template."));
    }

    return request({
      ...options,
      timeoutMs: options.timeoutMs ?? GENERATE_TIMEOUT_MS,
      method: "POST",
      path: "/api/generate",
      auth: true,
      body: {
        ...(templateId ? { templateId } : {}),
        ...(prompt ? { prompt } : {}),
      },
      parse: toGenerateResult,
    });
  },
};
