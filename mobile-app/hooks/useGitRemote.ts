import { useCallback, useRef, useState } from "react";
import { isUnauthenticated, userFacingMessage } from "@/lib/api";
import {
  connectGit,
  disconnectGit,
  exportToGit,
  listGitConnections,
  type GitConnection,
  type GitExportOptions,
  type GitExportResult,
  type GitProvider,
} from "@/lib/gitApi";

/**
 * React access to one Git service (GitHub or Bitbucket): the connection and the "push this
 * project" action.
 *
 *   const github = useGitRemote("github");
 *   await github.load();                                   // is it connected?
 *   await github.connect({ token, email? });               // true when connected
 *   await github.exportProject(projectId, { repo, visibility, workspace? });
 *   await github.disconnect();
 *
 * State for the screen: connection (null = not connected), status, busy (which action is
 * running), error (a message to show in place) and lastResult (where the last push went).
 *
 * Messages are kept in `error` instead of toasts because the screen shows this inside a modal,
 * and a toast can sit behind a native modal. Only one action runs at a time. A signed-out error
 * is left to the app's sign-in handling, like the other screens.
 */

export type GitRemoteStatus = "idle" | "loading" | "ready" | "failed";
export type GitRemoteBusy = "none" | "connecting" | "disconnecting" | "exporting";

export interface UseGitRemote {
  connection: GitConnection | null;
  status: GitRemoteStatus;
  busy: GitRemoteBusy;
  error: string | null;
  lastResult: GitExportResult | null;
  load: () => Promise<void>;
  connect: (input: { token: string; email?: string }) => Promise<boolean>;
  disconnect: () => Promise<void>;
  exportProject: (projectId: string, options: GitExportOptions) => Promise<GitExportResult | null>;
  clearMessages: () => void;
}

export function useGitRemote(
  provider: GitProvider,
  /** Replaces the project export (Mode A builds push from their own route). */
  push?: (options: GitExportOptions) => Promise<GitExportResult>,
): UseGitRemote {
  const [connection, setConnection] = useState<GitConnection | null>(null);
  const [status, setStatus] = useState<GitRemoteStatus>("idle");
  const [busy, setBusy] = useState<GitRemoteBusy>("none");
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<GitExportResult | null>(null);
  const busyRef = useRef(false);

  const fail = useCallback((e: unknown) => {
    if (!isUnauthenticated(e)) {
      setError(userFacingMessage(e));
    }
  }, []);

  const load = useCallback(async () => {
    setStatus("loading");
    setError(null);
    try {
      const all = await listGitConnections();
      setConnection(all.find((item) => item.provider === provider) ?? null);
      setStatus("ready");
    } catch (e) {
      setStatus("failed");
      fail(e);
    }
  }, [provider, fail]);

  /** Runs one action at a time. Returns null when it failed or another action was running. */
  const run = useCallback(
    async <T>(kind: GitRemoteBusy, work: () => Promise<T>): Promise<T | null> => {
      if (busyRef.current) return null;
      busyRef.current = true;
      setBusy(kind);
      setError(null);
      try {
        return await work();
      } catch (e) {
        fail(e);
        return null;
      } finally {
        busyRef.current = false;
        setBusy("none");
      }
    },
    [fail],
  );

  const connect = useCallback(
    async (input: { token: string; email?: string }) => {
      const saved = await run("connecting", () => connectGit(provider, { ...input, token: input.token.trim() }));
      if (saved === null) return false;
      setConnection(saved);
      setStatus("ready");
      return true;
    },
    [provider, run],
  );

  const disconnect = useCallback(async () => {
    const done = await run("disconnecting", async () => {
      await disconnectGit(provider);
      return true;
    });
    if (done === true) {
      setConnection(null);
      setLastResult(null);
    }
  }, [provider, run]);

  const exportProject = useCallback(
    async (projectId: string, options: GitExportOptions) => {
      setLastResult(null);
      const result = await run("exporting", () => (push ? push(options) : exportToGit(provider, projectId, options)));
      if (result !== null) setLastResult(result);
      return result;
    },
    [provider, run, push],
  );

  const clearMessages = useCallback(() => {
    setError(null);
    setLastResult(null);
  }, []);

  return { connection, status, busy, error, lastResult, load, connect, disconnect, exportProject, clearMessages };
}
