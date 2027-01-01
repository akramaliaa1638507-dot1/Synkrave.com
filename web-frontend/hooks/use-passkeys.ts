"use client";

import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api/client";
import { describeApiError } from "@/lib/api/describe-error";
import type { AuthResponse } from "@/lib/api/types";
import { sessionQueryKey } from "./use-session";

export interface Passkey {
  id: string;
  synced: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

interface Ceremony<T> {
  challengeId: string;
  options: T;
}

const listKey = (userId: string) => ["passkeys", userId] as const;

/** The browser's own errors (closing the prompt is the usual one) get plain words. */
export function describePasskeyError(error: unknown): string {
  if (error instanceof Error && (error.name === "NotAllowedError" || error.name === "AbortError")) {
    return "Cancelled. No passkey was used.";
  }
  if (error instanceof Error && error.name === "InvalidStateError") return "This device already has a passkey for your account.";
  return describeApiError(error);
}

export function usePasskeyLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      type Options = Parameters<typeof startAuthentication>[0]["optionsJSON"];
      const start = await apiFetch<Ceremony<Options>>("/api/auth/passkey/login/options", { method: "POST" });
      const response = await startAuthentication({ optionsJSON: start.options });
      return apiFetch<AuthResponse>("/api/auth/passkey/login/verify", {
        method: "POST",
        body: { challengeId: start.challengeId, response },
      });
    },
    onSuccess: (result) => queryClient.setQueryData(sessionQueryKey, result.user),
  });
}

export function usePasskeys(userId: string) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: listKey(userId) });
  const list = useQuery({
    queryKey: listKey(userId),
    queryFn: async () => (await apiFetch<{ passkeys: Passkey[] }>("/api/auth/passkeys")).passkeys,
  });
  const add = useMutation({
    mutationFn: async (password: string) => {
      type Options = Parameters<typeof startRegistration>[0]["optionsJSON"];
      const start = await apiFetch<Ceremony<Options>>("/api/auth/passkey/register/options", {
        method: "POST",
        body: password === "" ? {} : { password },
      });
      const response = await startRegistration({ optionsJSON: start.options });
      await apiFetch<unknown>("/api/auth/passkey/register/verify", {
        method: "POST",
        body: { challengeId: start.challengeId, response },
      });
    },
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/api/auth/passkeys/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: refresh,
  });
  return { list, add, remove };
}
