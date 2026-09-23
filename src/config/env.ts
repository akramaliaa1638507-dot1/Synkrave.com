export const ENV = {
  isDev: process.env.NODE_ENV !== "production",
  isProd: process.env.NODE_ENV === "production",
};

export interface AppEnv {
  SESSION_TTL_DAYS: number;
  GOOGLE_CLIENT_ID: string | undefined;
  CORS_ORIGIN: string | undefined;
}

let cached: AppEnv | undefined;

/** Lazily read and cache process.env into typed, defaulted config. */
export function getEnv(): AppEnv {
  if (cached) return cached;

  const ttlRaw = Number(process.env.SESSION_TTL_DAYS);
  const sessionTtlDays = Number.isFinite(ttlRaw) && ttlRaw > 0 ? ttlRaw : 30;

  cached = {
    SESSION_TTL_DAYS: sessionTtlDays,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID?.trim() || undefined,
    CORS_ORIGIN: process.env.CORS_ORIGIN?.trim() || undefined,
  };

  return cached;
}
