"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch, isUnauthenticated } from "@/lib/api/client";
import { finishSignOut } from "./use-auth-actions";

/** POST /api/auth/logout-all: ends every session of this person, on every device, this one too. */
export function useLogoutAll() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      try {
        await apiFetch<void>("/api/auth/logout-all", { method: "POST" });
      } catch (error) {
        if (!isUnauthenticated(error)) throw error;
      }
    },
    onSuccess: () => {
      finishSignOut(queryClient);
    },
  });
}

/**
 * DELETE /api/auth/me. The server refuses with 409 subscription_active on a paid plan and with
 * 400 password_required when the account has a password and none was sent. Never retried.
 */
export function useDeleteAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (password: string | undefined) =>
      apiFetch<void>("/api/auth/me", {
        method: "DELETE",
        body: password === undefined ? {} : { password },
      }),
    onSuccess: () => {
      finishSignOut(queryClient);
    },
  });
}

/** POST /api/feedback. One per person per 24 hours (429 feedback_limit). */
export function useSubmitFeedback() {
  return useMutation({
    mutationFn: (input: { rating: number; comment: string | undefined }) =>
      apiFetch<{ success: true }>("/api/feedback", {
        method: "POST",
        body: input.comment === undefined ? { rating: input.rating } : { rating: input.rating, comment: input.comment },
      }),
  });
}
