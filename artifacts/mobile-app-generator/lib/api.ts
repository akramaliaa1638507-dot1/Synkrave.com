import { z } from "zod";

export interface CallOptions {
  signal?: AbortSignal;
}

export const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  tier: z.enum(["free", "premium"]),
});

export const templateSchema = z.object({
  id: z.string(),
  title: z.string(),
  summary: z.string(),
  icon: z.string(),
  domain: z.string(),
  tags: z.array(z.string()),
  locked: z.boolean(),
  promptMode: z.enum(["structured", "freeform"]),
});

export const templateDomainSchema = z.object({
  id: z.string(),
  label: z.string(),
});

export const templateCatalogSchema = z.object({
  domains: z.array(templateDomainSchema),
  templates: z.array(templateSchema),
});

export const authSessionSchema = z.object({
  token: z.string(),
  expiresAt: z.string(),
  user: userSchema,
});

const modelSchema = z.object({
  id: z.string(),
  label: z.string(),
  provider: z.enum(["anthropic", "google", "openai"]),
  status: z.enum(["active", "coming_soon"]),
  recommended: z.boolean(),
});

const modelCatalogSchema = z.object({ models: z.array(modelSchema) });

export type User = z.infer<typeof userSchema>;
export type Template = z.infer<typeof templateSchema>;
export type TemplateDomain = z.infer<typeof templateDomainSchema>;
export type TemplateCatalog = z.infer<typeof templateCatalogSchema>;
export type AuthSession = z.infer<typeof authSessionSchema>;
export type ModelDefinition = z.infer<typeof modelSchema>;
export type ModelCatalog = z.infer<typeof modelCatalogSchema>;

export interface GenerateInput {
  templateId?: string;
  prompt?: string;
  model?: string;
}

function expectShape<T extends z.ZodTypeAny>(schema: T) {
  return (data: unknown): z.infer<T> => schema.parse(data);
}

async function request<T>(
  options: { method: string; path: string; body?: unknown; auth?: boolean; parse: (d: unknown) => T } & CallOptions
): Promise<T> {
  const base = process.env.EXPO_PUBLIC_API_URL || "";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  
  const response = await fetch(`${base}${options.path}`, {
    method: options.method,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData.error || "Network request failed");
  }

  const data = await response.json();
  return options.parse(data);
}

export const api = {
  getTemplates(options: CallOptions = {}): Promise<TemplateCatalog> {
    return request({
      ...options,
      method: "GET",
      path: "/api/templates",
      auth: true,
      parse: expectShape(templateCatalogSchema),
    });
  },

  getModels(options: CallOptions = {}): Promise<ModelCatalog> {
    return request({
      ...options,
      method: "GET",
      path: "/api/models",
      auth: true,
      parse: expectShape(modelCatalogSchema),
    });
  },

  generate(input: GenerateInput, options: CallOptions = {}): Promise<any> {
    return request({
      ...options,
      method: "POST",
      path: "/api/generate",
      body: { 
        ...(input.templateId ? { templateId: input.templateId } : {}), 
        ...(input.prompt ? { prompt: input.prompt } : {}), 
        ...(input.model ? { model: input.model } : {}) 
      },
      parse: (d) => d,
    });
  },

  loginWithGoogle(idToken: string, options: CallOptions = {}): Promise<AuthSession> {
    return request({
      ...options,
      method: "POST",
      path: "/api/auth/google",
      body: { idToken },
      parse: expectShape(z.object({ token: z.string(), expiresAt: z.string(), user: userSchema })),
    });
  },
};

export function userFacingMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) return error.message;
  return fallback;
}
