import { useCallback, useEffect, useRef, useState } from "react";
import { isUnauthenticated, userFacingMessage } from "@/lib/api";
import {
  connectVercel,
  deployToVercel,
  disconnectVercel,
  getVercelConnection,
  getVercelDeployment,
  isTransientError,
  type VercelConnection,
  type VercelDeployment,
} from "@/lib/vercelApi";
import { delay, runDeploy, waitUntilReady, type DeployDeps } from "@/lib/vercelDeploy";

/**
 * React access to Vercel: the connection and the "deploy this project's preview" action.
 *
 *   const vercel = useVercelDeploy();
 *   await vercel.load();                              // is Vercel connected?
 *   await vercel.connect({ token, teamId? });         // true when connected
 *   await vercel.deploy(projectId);                   // creates the preview and waits for it
 *   await vercel.checkAgain(projectId);               // after "still building"
 *   await vercel.disconnect();
 *
 * State for the screen: connection (null = not connected), status, busy (which action is
 * running), error (a message to show in place), deployment (the latest known state of the
 * preview, with its url once there is one) and stillBuilding (we stopped waiting but the build
 * had not finished).
 *
 * Same rules as hooks/useGitRemote.ts: messages stay in `error` instead of toasts because the
 * screen is inside a modal, only one action runs at a time, and a signed-out error is left to
 * the app's sign-in handling. Leaving the screen stops any polling.
 */

export type VercelStatus = "idle" | "loading" | "ready" | "failed";
export type VercelBusy = "none" | "connecting" | "disconnecting" | "deploying" | "checking";

export interface UseVercelDeploy {
  connection: VercelConnection | null;
  status: VercelStatus;
  busy: VercelBusy;
  error: string | null;
  deployment: VercelDeployment | null;
  stillBuilding: boolean;
  load: () => Promise<void>;
  connect: (input: { token: string; teamId?: string }) => Promise<boolean>;
  disconnect: () => Promise<void>;
  deploy: (projectId: string) => Promise<VercelDeployment | null>;
  checkAgain: (projectId: string) => Promise<VercelDeployment | null>;
  clearMessages: () => void;
}

const CHECK_AGAIN_POLLS = 15;

/** How a deploy is started and checked. The default is a saved project; a Mode A build passes its own. */
export interface DeployTarget {
  start: (id: string) => ReturnType<typeof deployToVercel>;
  check: (id: string, deploymentId: string) => Promise<VercelDeployment>;
}

const PROJECT_TARGET: DeployTarget = { start: deployToVercel, check: getVercelDeployment };

export function useVercelDeploy(target: DeployTarget = PROJECT_TARGET): UseVercelDeploy {
  const [connection, setConnection] = useState<VercelConnection | null>(null);
  const [status, setStatus] = useState<VercelStatus>("idle");
  const [busy, setBusy] = useState<VercelBusy>("none");
  const [error, setError] = useState<string | null>(null);
  const [deployment, setDeployment] = useState<VercelDeployment | null>(null);
  const [stillBuilding, setStillBuilding] = useState(false);
  const busyRef = useRef(false);
  const runRef = useRef(0);

  // Leaving the screen ends any polling loop: it sees a new run number and stops.
  useEffect(
    () => () => {
      runRef.current += 1;
    },
    [],
  );

  const fail = useCallback((e: unknown) => {
    if (!isUnauthenticated(e)) {
      setError(userFacingMessage(e));
    }
  }, []);

  const load = useCallback(async () => {
    setStatus("loading");
    setError(null);
    try {
      setConnection(await getVercelConnection());
      setStatus("ready");
    } catch (e) {
      setStatus("failed");
      fail(e);
    }
  }, [fail]);

  /** Runs one action at a time. Returns null when it failed or another action was running. */
  const run = useCallback(
    async <T>(kind: VercelBusy, work: () => Promise<T>): Promise<T | null> => {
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
    async (input: { token: string; teamId?: string }) => {
      const saved = await run("connecting", () => connectVercel({ ...input, token: input.token.trim() }));
      if (saved === null) return false;
      setConnection(saved);
      setStatus("ready");
      return true;
    },
    [run],
  );

  const disconnect = useCallback(async () => {
    const done = await run("disconnecting", async () => {
      await disconnectVercel();
      return true;
    });
    if (done === true) {
      setConnection(null);
      setDeployment(null);
      setStillBuilding(false);
    }
  }, [run]);

  const depsFor = useCallback((projectId: string, myRun: number, start: DeployDeps["start"]): DeployDeps => ({
    start,
    check: (deploymentId) => target.check(projectId, deploymentId),
    sleep: delay,
    isCancelled: () => runRef.current !== myRun,
    onUpdate: setDeployment,
    isTransient: isTransientError,
  }), [target]);

  const deploy = useCallback(
    async (projectId: string) => {
      if (busyRef.current) return null;
      runRef.current += 1;
      const myRun = runRef.current;
      setDeployment(null);
      setStillBuilding(false);

      const outcome = await run("deploying", () => runDeploy(depsFor(projectId, myRun, () => target.start(projectId))));
      if (outcome === null) {
        // A hard failure. Don't leave a half-built deployment on screen next to the error.
        setDeployment(null);
        return null;
      }
      if (outcome.kind === "cancelled") return null;
      setDeployment(outcome.deployment);
      setStillBuilding(outcome.kind === "pending");
      return outcome.deployment;
    },
    [run, depsFor, target],
  );

  const checkAgain = useCallback(
    async (projectId: string) => {
      if (busyRef.current || deployment === null) return null;
      const current = deployment;
      const myRun = runRef.current;

      const outcome = await run("checking", () =>
        waitUntilReady(current, depsFor(projectId, myRun, async () => current), { maxPolls: CHECK_AGAIN_POLLS }),
      );
      if (outcome === null || outcome.kind === "cancelled") return null;
      setDeployment(outcome.deployment);
      setStillBuilding(outcome.kind === "pending");
      return outcome.deployment;
    },
    [run, depsFor, deployment],
  );

  /** Also stops any polling in progress, so a preview never reports into a screen that moved on. */
  const clearMessages = useCallback(() => {
    runRef.current += 1;
    setError(null);
    setDeployment(null);
    setStillBuilding(false);
  }, []);

  return { connection, status, busy, error, deployment, stillBuilding, load, connect, disconnect, deploy, checkAgain, clearMessages };
}
