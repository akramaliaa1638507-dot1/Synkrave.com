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
  provider: "anthropic" | "google" | "openai";
  status: "active" | "coming_soon";
  recommended: boolean;
}

export interface ModelCatalog {
  models: ModelDefinition[];
}

export interface AuthSession {
  token: string;
  expiresAt: string;
  user: {
    id: string;
    email: string;
    name?: string;
  };
}

const API_URL = process.env.EXPO_PUBLIC_DOMAIN || "";

export function userFacingMessage(error: any, fallback: string): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return fallback;
}

async function request(config: { method: string; path: string; body?: any; auth?: boolean; signal?: AbortSignal; parse?: (data: any) => any }) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const options: RequestInit = {
    method: config.method,
    headers,
    signal: config.signal,
  };

  if (config.body) {
    options.body = JSON.stringify(config.body);
  }

  const response = await fetch(`${API_URL}${config.path}`, options);
  if (!response.ok) {
    const errText = await response.text().catch(() => "Network error");
    throw new Error(errText || `Request failed with status ${response.status}`);
  }

  const data = await response.json();
  return config.parse ? config.parse(data) : data;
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
          user: data.user || { id: "unknown", email: "user@google.com" }
        } as AuthSession;
      },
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

  async generate(input: GenerateInput, options: CallOptions = {}): Promise<any> {
    return request({
      ...options,
      method: "POST",
      path: "/api/generate",
      auth: true,
      body: {
        type: input.templateId,
        prompt: input.prompt,
        model: input.model
      },
    });
  }
};
