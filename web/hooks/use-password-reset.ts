"use client";

import { useMutation } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api/client";

export interface ForgotPasswordInput {
  email: string;
}

export interface ResetPasswordInput {
  email: string;
  /** Exactly 6 digits. */
  code: string;
  newPassword: string;
}

/**
 * Asks the backend to email a 6-digit code. The answer is always the same 200 whether or not an
 * account exists, so a screen must never say "we found your account" or "we did not".
 */
export function useForgotPassword() {
  return useMutation({
    mutationFn: (input: ForgotPasswordInput) =>
      apiFetch<{ message: string }>("/api/auth/forgot-password", { method: "POST", body: input }),
  });
}

/**
 * Sets the new password. Answers 204 and signs the account out everywhere, so it does NOT sign
 * the person in: the screen sends them back to sign in.
 */
export function useResetPassword() {
  return useMutation({
    mutationFn: (input: ResetPasswordInput) =>
      apiFetch<void>("/api/auth/reset-password", { method: "POST", body: input }),
  });
}
