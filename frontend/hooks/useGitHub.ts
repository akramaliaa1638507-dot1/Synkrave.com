import { useCallback, useRef, useState } from "react";
import { isUnauthenticated, userFacingMessage } from "@/lib/api";
import {
  connectGit,
  disconnectGit,
  exportToGitHub,
  listGitConnections,
  type GitConnection,
  type GitHubExportOptions,
  type GitHubExportResult,
} from "@/lib/gitApi";

/**
 * React access to the GitHub connection and the "push this project" action.
 *
 *   const github = useGitHub();
 *   await github.load();                          // is GitHub connected?
 *   await github.connect(token);                  // true when connected
 *   await github.exportProject(projectId, { repo, visibility });
 *   await github.disconnect();
 *
 * State for the screen: connection (null = not connected), status, busy (which action is
 * running), error (a message to show in place) and lastResult (where the last push went).
 *
 * Messages are kept in `error` instead of toasts because the screen shows this inside a modal,
 * and a toast can sit behind a native modal. Only one action runs at a time. A signed-out error
 * is left to the app's sign-in handling, like the other screens.
 */

export type GitHubStatus = "idle" | "loading" | "ready" | "failed";
export type GitHubBusy = "none" | "connecting" | "disconnecting" | "exporting";

export interface UseGitHub {
  connection: GitConnection | null;
  status: GitHubStatus;
  busy: GitHubBusy;
  error: string | null;
  lastResult: GitHubExportResult | null;
  load: () => Promise<void>;
  connect: (token: string) => Promise<boolean>;
  disconnect: () => Promise<void>;
  exportProject: (projectId: string, options: GitHubExportOptions) => Promise<GitHubExportResult | null>;
  clearMessages: () => void;
}

export function useGitHub(): UseGitHub {
  const [connection, setConnection] = useState<GitConnection | null>(null);
  const [status, setStatus] = useState<GitHubStatus>("idle");
  const [busy, setBusy] = useState<GitHubBusy>("none");
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<GitHubExportResult | null>(null);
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
      setConnection(all.find((item) => item.provider === "github") ?? null);
      setStatus("ready");
    } catch (e) {
      setStatus("failed");
      fail(e);
    }
  }, [fail]);

  /** Runs one action at a time. Returns null when it failed or another action was running. */
  const run = useCallback(
    async <T>(kind: GitHubBusy, work: () => Promise<T>): Promise<T | null> => {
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
    async (token: string) => {
      const saved = await run("connecting", () => connectGit("github", { token: token.trim() }));
      if (saved === null) return false;
      setConnection(saved);
      setStatus("ready");
      return true;
    },
    [run],
  );

  const disconnect = useCallback(async () => {
    const done = await run("disconnecting", async () => {
      await disconnectGit("github");
      return true;
    });
    if (done === true) {
      setConnection(null);
      setLastResult(null);
    }
  }, [run]);

  const exportProject = useCallback(
    async (projectId: string, options: GitHubExportOptions) => {
      setLastResult(null);
      const result = await run("exporting", () => exportToGitHub(projectId, options));
      if (result !== null) setLastResult(result);
      return result;
    },
    [run],
  );

  const clearMessages = useCallback(() => {
    setError(null);
    setLastResult(null);
  }, []);

  return { connection, status, busy, error, lastResult, load, connect, disconnect, exportProject, clearMessages };
}
