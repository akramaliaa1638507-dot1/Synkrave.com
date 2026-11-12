import type { VercelDeployment } from "./vercelApi";

/**
 * The "deploy, then wait until it is ready" logic, with no React and no network of its own.
 * Everything it needs is passed in, so it can be tested without a phone or a server (the same
 * idea as lib/editController.ts and lib/generationController.ts).
 *
 *   runDeploy(deps)                       start a deployment, then poll it until it is ready
 *   waitUntilReady(deployment, deps)      keep polling an existing deployment
 *
 * Outcomes:
 *   ready      the preview is live
 *   pending    still building when we stopped waiting. Not a failure: check again later
 *   cancelled  the screen went away. Nothing more should be shown
 *
 * Anything else throws and the caller shows the message: the server turns a failed or canceled
 * Vercel build into a 422, and a disconnected or rejected token into a 409. Short network blips
 * while polling are retried a few times before giving up.
 */

export const POLL_INTERVAL_MS = 2_000;
/** 45 polls at 2 seconds is about 90 seconds of waiting. */
export const MAX_POLLS = 45;
const MAX_CONSECUTIVE_BLIPS = 3;

export interface DeployDeps {
  start: () => Promise<VercelDeployment>;
  check: (deploymentId: string) => Promise<VercelDeployment>;
  sleep: (ms: number) => Promise<void>;
  isCancelled: () => boolean;
  onUpdate: (deployment: VercelDeployment) => void;
  isTransient: (error: unknown) => boolean;
}

export interface WaitOptions {
  intervalMs?: number;
  maxPolls?: number;
}

export type DeployOutcome =
  | { kind: "ready"; deployment: VercelDeployment }
  | { kind: "pending"; deployment: VercelDeployment }
  | { kind: "cancelled"; deployment: VercelDeployment };

export function delay(ms: number): Promise<void> {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

export async function waitUntilReady(
  first: VercelDeployment,
  deps: DeployDeps,
  options: WaitOptions = {},
): Promise<DeployOutcome> {
  const intervalMs = options.intervalMs ?? POLL_INTERVAL_MS;
  const maxPolls = options.maxPolls ?? MAX_POLLS;
  let current = first;
  let polls = 0;
  let blips = 0;

  while (!current.ready && polls < maxPolls) {
    if (current.state === "error" || current.state === "canceled") {
      throw new Error("The preview failed on Vercel. Try again.");
    }

    await deps.sleep(intervalMs);
    if (deps.isCancelled()) return { kind: "cancelled", deployment: current };
    polls += 1;

    try {
      current = await deps.check(current.deploymentId);
      blips = 0;
    } catch (error) {
      blips += 1;
      if (deps.isTransient(error) && blips < MAX_CONSECUTIVE_BLIPS) continue;
      throw error;
    }

    if (deps.isCancelled()) return { kind: "cancelled", deployment: current };
    deps.onUpdate(current);
  }

  return current.ready ? { kind: "ready", deployment: current } : { kind: "pending", deployment: current };
}

export async function runDeploy(deps: DeployDeps, options: WaitOptions = {}): Promise<DeployOutcome> {
  const started = await deps.start();
  if (deps.isCancelled()) return { kind: "cancelled", deployment: started };
  deps.onUpdate(started);
  return waitUntilReady(started, deps, options);
}
