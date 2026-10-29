"use client";

import { useQuery } from "@tanstack/react-query";
import { apiFetch, isUnauthenticated } from "@/lib/api/client";
import type { AuthUser, MeResponse } from "@/lib/api/types";

export const sessionQueryKey = ["auth", "me"] as const;

/**
 * Who is signed in. Client-side only: there is no middleware that reads the cookie, because
 * gating on it causes redirect loops (an expired cookie bounces between a page and /login).
 *
 * app/page.tsx reads the cookie on the server only as a render hint (landing page or app first).
 * It never redirects, so it cannot loop. This hook stays the only real answer.
 *
 * Three states a screen must tell apart:
 *   isPending                  still asking
 *   data === null              answered 401: signed out
 *   data is a user             signed in
 *   isError (data undefined)   could not check (503 database, network). NOT signed out. Show a
 *                              retry, and never send the person to the sign-in page for this.
 */
export function useSession() {
  return useQuery<AuthUser | null>({
    queryKey: sessionQueryKey,
    queryFn: async ({ signal }) => {
      try {
        const { user } = await apiFetch<MeResponse>("/api/auth/me", { signal });
        return user;
      } catch (error) {
        if (isUnauthenticated(error)) return null;
        throw error;
      }
    },
    staleTime: 60_000,
  });
}
