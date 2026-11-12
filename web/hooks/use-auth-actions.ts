"use client";

import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { apiFetch, isUnauthenticated } from "@/lib/api/client";
import type { AuthResponse } from "@/lib/api/types";
import { resetClientStores } from "@/lib/stores/reset";
import { sessionQueryKey } from "./use-session";

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput {
  email: string;
  password: string;
  /** The backend field is displayName (not name). The body is strict, so extra fields are a 400. */
  displayName?: string;
}

/**
 * The browser side of being signed out (log out, log out everywhere, account deleted): record the
 * signed-out state first, then drop everything cached for the previous person.
 *
 * queryClient.clear() is NOT used on purpose. It also removes the query the screen is watching and
 * the mutation that is still running, so the screen kept showing the old person ("Logging out..."
 * until a manual refresh). Setting the session to null on the existing query updates the screen
 * at once, and only the other cached data is removed. The small in-memory stores (helper chat,
 * voice language) are reset too.
 */
export function finishSignOut(queryClient: QueryClient): void {
  queryClient.setQueryData(sessionQueryKey, null);
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== sessionQueryKey[0] });
  resetClientStores();
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: LoginInput) => apiFetch<AuthResponse>("/api/auth/login", { method: "POST", body: input }),
    onSuccess: (result) => {
      queryClient.setQueryData(sessionQueryKey, result.user);
    },
  });
}

export function useRegister() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: RegisterInput) =>
      apiFetch<AuthResponse>("/api/auth/register", { method: "POST", body: input }),
    onSuccess: (result) => {
      queryClient.setQueryData(sessionQueryKey, result.user);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      try {
        await apiFetch<void>("/api/auth/logout", { method: "POST" });
      } catch (error) {
        // Already signed out on the server is the outcome we wanted. Anything else (503, network)
        // means the session may still exist, so it must reach the caller.
        if (!isUnauthenticated(error)) throw error;
      }
    },
    onSuccess: () => {
      finishSignOut(queryClient);
    },
  });
}

/**
 * Google sign-in. The browser gets a Google ID token from Google's own button; this sends it to
 * POST /api/auth/google, which checks it with Google, links or creates the account and answers
 * with the same session as a password sign-in. The body is strict: only `token` is allowed.
 */
export function useGoogleLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (token: string) => apiFetch<AuthResponse>("/api/auth/google", { method: "POST", body: { token } }),
    onSuccess: (result) => {
      queryClient.setQueryData(sessionQueryKey, result.user);
    },
  });
}
