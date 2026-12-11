"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { pushBuildToGit, type ExportExtras } from "@/lib/api/build";
import { ApiError } from "@/lib/api/client";
import { describeApiError } from "@/lib/api/describe-error";
import {
  connectGit,
  disconnectGit,
  fetchGitConnections,
  pushToGit,
  type GitConnection,
  type GitProvider,
  type GitPushOptions,
  type GitPushResult,
} from "@/lib/api/git";

/** Answers that mean the saved connection on screen is out of date. */
const STALE_CONNECTION_CODES = new Set(["github_not_connected", "bitbucket_not_connected", "git_token_rejected", "git_connection_unreadable"]);

/**
 * Git push for one project: the GitHub and Bitbucket connections and the push. It is used by the
 * project SCREEN, not by the sheet, so a push that is running, and its result, survive closing the sheet.
 *
 *   connections   the saved connections. Only asked for once the sheet was opened.
 *   results       the last push result of each provider, until the next push or a disconnect
 *   errors        a sentence per provider to show in the sheet. Cleared when that provider's next action starts.
 *   busy          which action is running: connecting, disconnecting, pushing, or none
 *   pushing       the provider being pushed to, or null
 */
export function useGitPush(userId: string, projectId: string, sheetOpen: boolean, source: "project" | "build" = "project") {
  const queryClient = useQueryClient();
  const connectionsKey = ["git-connections", userId] as const;
  const [results, setResults] = useState<Partial<Record<GitProvider, GitPushResult>>>({});
  const [errors, setErrors] = useState<Partial<Record<GitProvider, string>>>({});
  /** Builds only: the environment variables the pushed project needs, from the last push. */
  const [extras, setExtras] = useState<ExportExtras | null>(null);

  const setError = (provider: GitProvider, message: string | null) =>
    setErrors((current) => {
      const next = { ...current };
      if (message === null) delete next[provider];
      else next[provider] = message;
      return next;
    });

  const clearResult = (provider: GitProvider) =>
    setResults((current) => {
      const next = { ...current };
      delete next[provider];
      return next;
    });

  const removeConnection = (provider: GitProvider) => {
    queryClient.setQueryData<GitConnection[]>(connectionsKey, (old) => (old ?? []).filter((item) => item.provider !== provider));
    clearResult(provider);
  };

  const connections = useQuery<GitConnection[]>({
    queryKey: connectionsKey,
    queryFn: ({ signal }) => fetchGitConnections(signal),
    enabled: sheetOpen,
    staleTime: 60_000,
  });

  const connect = useMutation({
    mutationFn: (input: { provider: GitProvider; token: string; email?: string }) =>
      connectGit(input.provider, input.email === undefined ? { token: input.token } : { token: input.token, email: input.email }),
    onMutate: (input) => setError(input.provider, null),
    onSuccess: (saved) =>
      queryClient.setQueryData<GitConnection[]>(connectionsKey, (old) => [...(old ?? []).filter((item) => item.provider !== saved.provider), saved]),
    onError: (failure, input) => setError(input.provider, describeApiError(failure)),
  });

  const disconnect = useMutation({
    mutationFn: (provider: GitProvider) => disconnectGit(provider),
    onMutate: (provider) => setError(provider, null),
    onSuccess: (_done, provider) => removeConnection(provider),
    onError: (failure, provider) => {
      // Already disconnected somewhere else: same end state.
      if (failure instanceof ApiError && failure.code === "connection_not_found") {
        removeConnection(provider);
        return;
      }
      setError(provider, describeApiError(failure));
    },
  });

  const push = useMutation({
    mutationFn: async (input: { provider: GitProvider; options: GitPushOptions }): Promise<GitPushResult> => {
      if (source === "build") {
        const pushed = await pushBuildToGit(projectId, input.provider, input.options);
        setExtras({ envVars: pushed.envVars, warnings: pushed.warnings });
        return pushed.result;
      }
      return pushToGit(input.provider, projectId, input.options);
    },
    onMutate: (input) => {
      setError(input.provider, null);
      clearResult(input.provider);
    },
    onSuccess: (result, input) => setResults((current) => ({ ...current, [input.provider]: result })),
    onError: async (failure, input) => {
      setError(input.provider, describeApiError(failure));
      if (failure instanceof ApiError && STALE_CONNECTION_CODES.has(failure.code)) {
        await queryClient.invalidateQueries({ queryKey: connectionsKey });
      }
    },
  });

  const busy = push.isPending ? "pushing" : connect.isPending ? "connecting" : disconnect.isPending ? "disconnecting" : "none";

  return {
    connections,
    results,
    errors,
    busy,
    working: busy !== "none",
    pushing: push.isPending ? (push.variables?.provider ?? null) : null,
    extras,
    connect: (provider: GitProvider, input: { token: string; email?: string }) => connect.mutate({ provider, ...input }),
    disconnect: (provider: GitProvider) => disconnect.mutate(provider),
    push: (provider: GitProvider, options: GitPushOptions) => push.mutate({ provider, options }),
  };
}

export type GitPush = ReturnType<typeof useGitPush>;
