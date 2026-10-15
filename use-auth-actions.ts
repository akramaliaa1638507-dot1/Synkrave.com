"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch, isUnauthenticated } from "@/lib/api/client";
import type { AuthResponse } from "@/lib/api/types";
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
      // Drop everything cached for the previous person, then record the signed-out state.
      queryClient.clear();
      queryClient.setQueryData(sessionQueryKey, null);
    },
  });
}
