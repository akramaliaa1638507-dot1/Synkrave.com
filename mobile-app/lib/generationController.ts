import {
  isApiError,
  isUnauthenticated,
  isUpgradeRequired,
  userFacingMessage,
  type CallOptions,
  type GenerateResult,
  type GenerationStatusResponse,
  type StartGenerationInput,
  type StartGenerationResponse,
} from "./api";
import { summarizeBlueprint } from "./blueprintSummary";

/**
 * The blueprint generation state machine, with no React so it can be tested alone.
 * hooks/useBlueprintGeneration.ts wraps it for React.
 *
 * A run starts in the background (POST /api/generate/start) and is then polled
 * (GET /api/generate/:id/status), the same way the website does it.
 *
 *   idle       nothing has run yet, or the wait was cancelled or reset
 *   running    a run is in flight (only one at a time, extra calls are ignored)
 *   succeeded  `result` holds a usable blueprint
 *   failed     `error` holds a message that is safe to show
 *
 * A response the server marks as not usable is treated as a failure, never shown as a success.
 * A failed run has already been refunded by the server. Errors are routed like this:
 *   - the session is no longer valid: no toast here, the session layer signs the person out
 *   - the plan does not allow it: a warning toast with an optional "See plans" action
 *   - anything else: an error toast with the message
 *
 * Cancel only stops the waiting. The server has no cancel route, so a run that was already
 * started still finishes there (and is refunded if it fails).
 */

export type GenerationStatus = "idle" | "running" | "succeeded" | "failed";

export interface GenerationState {
  status: GenerationStatus;
  result: GenerateResult | null;
  error: string | null;
  /** The server's code for a refused start, when it sent one. */
  errorCode?: string;
  /** Milliseconds since the epoch when the current run started. */
  startedAt: number | null;
}

export const INITIAL_GENERATION_STATE: GenerationState = {
  status: "idle",
  result: null,
  error: null,
  startedAt: null,
};

export const UNUSABLE_MESSAGE =
  "We couldn't build a usable blueprint from that. Describe the data you need in more detail and try again.";

export const TIMEOUT_MESSAGE =
  "This is taking longer than expected. If it does not finish, your credit is returned automatically after about 10 minutes.";

const GIVE_UP_AFTER_MS = 6 * 60 * 1000;
const MAX_POLL_FAILURES = 3;
const MIN_POLL_MS = 1000;
const MAX_POLL_MS = 10_000;

export interface GenerationApi {
  startGeneration(input: StartGenerationInput, options?: CallOptions): Promise<StartGenerationResponse>;
  generationStatus(generationId: string, options?: CallOptions): Promise<GenerationStatusResponse>;
}

export interface GenerationNotifier {
  success(title: string, message?: string): void;
  warning(
    title: string,
    message?: string,
    options?: { action?: { label: string; onPress: () => void } },
  ): void;
  error(title: string, message?: string): void;
}

export interface GenerationControllerDeps {
  api: GenerationApi;
  notifier: GenerationNotifier;
  /** When set, plan-limit warnings get a "See plans" button that calls this. */
  onUpgrade?: () => void;
  now?: () => number;
  /** Waits ms. Tests pass a fast one. */
  sleep?: (ms: number) => Promise<void>;
}

export interface GenerationController {
  getState(): GenerationState;
  subscribe(listener: () => void): () => void;
  /** Ignored while another run is in flight. */
  run(request: StartGenerationInput): Promise<void>;
  /** Stops waiting for the run in flight, if any, and returns to idle without a message. */
  cancel(): void;
  /** Cancels and clears everything. */
  reset(): void;
}

/** A blip in the connection, the status limiter saying wait, or a server hiccup is worth another try. */
function canKeepPolling(error: unknown): boolean {
  if (!isApiError(error)) return false;
  return error.code === "network_error" || error.status === 429 || error.status >= 500;
}

export function createGenerationController(deps: GenerationControllerDeps): GenerationController {
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const listeners = new Set<() => void>();

  let state: GenerationState = INITIAL_GENERATION_STATE;
  let runId = 0;
  let abort: AbortController | null = null;

  function setState(next: GenerationState): void {
    state = next;
    for (const listener of [...listeners]) {
      listener();
    }
  }

  function stopInFlight(): void {
    runId += 1;
    if (abort !== null) {
      abort.abort();
      abort = null;
    }
  }

  function fail(error: unknown): void {
    const message = userFacingMessage(error);
    const code = (error as { code?: unknown } | null)?.code;
    setState({ status: "failed", result: null, error: message, errorCode: typeof code === "string" ? code : undefined, startedAt: null });

    if (isUpgradeRequired(error)) {
      const onUpgrade = deps.onUpgrade;
      deps.notifier.warning(
        "Upgrade required",
        message,
        onUpgrade ? { action: { label: "See plans", onPress: onUpgrade } } : undefined,
      );
    } else {
      deps.notifier.error("Generation failed", message);
    }
  }

  return {
    getState: () => state,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    async run(request) {
      if (state.status === "running") {
        return;
      }

      const templateId = request.templateId?.trim();
      if (!templateId) {
        setState({ status: "failed", result: null, error: "Choose a template or describe your idea first.", startedAt: null });
        return;
      }
      const prompt = request.prompt?.trim();

      stopInFlight();
      const id = runId;
      const controller = new AbortController();
      abort = controller;
      const signal = controller.signal;
      const startedAt = now();
      setState({ status: "running", result: null, error: null, startedAt });

      try {
        const started = await deps.api.startGeneration(
          {
            templateId,
            kind: request.kind,
            ...(prompt ? { prompt } : {}),
            ...(request.model ? { model: request.model } : {}),
          },
          { signal },
        );
        if (id !== runId) {
          return;
        }

        const interval = Math.min(Math.max(started.pollAfterMs, MIN_POLL_MS), MAX_POLL_MS);
        const deadline = startedAt + GIVE_UP_AFTER_MS;
        let failures = 0;

        while (id === runId) {
          await sleep(interval);
          if (id !== runId) {
            return;
          }

          let status: GenerationStatusResponse | null = null;
          try {
            status = await deps.api.generationStatus(started.generationId, { signal });
            failures = 0;
          } catch (error) {
            if (id !== runId) {
              return;
            }
            failures += 1;
            if (!canKeepPolling(error) || failures >= MAX_POLL_FAILURES) {
              throw error;
            }
          }
          if (id !== runId) {
            return;
          }

          if (status !== null && status.status === "failed") {
            abort = null;
            setState({ status: "failed", result: null, error: status.message, startedAt: null });
            deps.notifier.error("Generation failed", status.message);
            return;
          }

          if (status !== null && status.status === "completed") {
            abort = null;
            if (!status.usable) {
              setState({ status: "failed", result: null, error: UNUSABLE_MESSAGE, startedAt: null });
              deps.notifier.warning("No usable blueprint", UNUSABLE_MESSAGE);
              return;
            }
            const result: GenerateResult = {
              usable: true,
              blueprint: status.blueprint,
              generationId: status.generationId,
              model: status.model,
              ...(status.schemaVersion !== undefined ? { schemaVersion: status.schemaVersion } : {}),
              ...(status.kind !== undefined ? { kind: status.kind } : {}),
            };
            setState({ status: "succeeded", result, error: null, startedAt: null });
            deps.notifier.success("Blueprint ready", `${result.blueprint.app_name}: ${summarizeBlueprint(result.blueprint)}.`);
            return;
          }

          if (now() >= deadline) {
            abort = null;
            setState({ status: "failed", result: null, error: TIMEOUT_MESSAGE, startedAt: null });
            deps.notifier.warning("Still working", TIMEOUT_MESSAGE);
            return;
          }
        }
      } catch (error) {
        if (id !== runId) {
          return;
        }
        abort = null;

        if (isApiError(error) && error.code === "aborted") {
          setState(INITIAL_GENERATION_STATE);
          return;
        }

        if (isUnauthenticated(error)) {
          // The session layer has already signed the person out and shown a message.
          setState(INITIAL_GENERATION_STATE);
          return;
        }

        fail(error);
      }
    },

    cancel() {
      if (state.status !== "running") {
        return;
      }
      stopInFlight();
      setState(INITIAL_GENERATION_STATE);
    },

    reset() {
      stopInFlight();
      setState(INITIAL_GENERATION_STATE);
    },
  };
}
