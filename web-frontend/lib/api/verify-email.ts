import { apiFetch } from "@/lib/api/client";

export function sendVerifyCode(): Promise<{ verified: boolean }> {
  return apiFetch("/api/auth/verify-email/send", { method: "POST", body: {} });
}

export function confirmVerifyCode(code: string): Promise<void> {
  return apiFetch("/api/auth/verify-email", { method: "POST", body: { code } });
}
