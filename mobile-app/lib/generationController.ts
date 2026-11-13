import {
  isApiError,
  isUnauthenticated,
  isUpgradeRequired,
  userFacingMessage,
  type CallOptions,
  type GenerateInput,
  type GenerateResult,
} from "./api";
import { summarizeBlueprint } from "./blueprintSummary";

/**
 * The blueprint generation state machine, with no React so it can be tested alone.
 * hooks/useBlueprintGeneration.ts wraps it for React.
 *
 *   idle       nothing has run yet, or the run was cancelled or reset
 *   running    a request is in flight (only one at a time, extra calls are ignored)
 *   succeeded  `result` holds a usable blueprint
 *   failed     `error` holds a message that is safe to show
 *
 * A response the server marks as not usable (an empty blueprint) is treated as a failure, never shown as a
 * success. Errors are routed like this:
 *   - the session is no longer valid: no toast here, the session layer signs the person out and says so
 *   - the plan does not allow it: a warning toast with an optional "See plans" action
 *   - anything else: an error toast with the server's message
 */

export type GenerationStatus = "idle" | "running" | "succeeded" | "failed";

export interface GenerationState {
  status: GenerationStatus;
  result: GenerateResult | null;
  error: string | null;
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

export interface GenerationApi {
  generate(input: GenerateInput, options?: CallOptions): Promise<GenerateResult>;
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
}

export interface GenerationController {
  getState(): GenerationState;
  subscribe(listener: () => void): () => void;
  /** Ignored while another run is in flight. */
  run(request: GenerateInput): Promise<void>;
  /** Stops the run in flight, if any, and returns to idle without a message. */
  cancel(): void;
  /** Cancels and clears everything. */
  reset(): void;
}

export function createGenerationController(deps: GenerationControllerDeps): GenerationController {
  const now = deps.now ?? Date.now;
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
      const prompt = request.prompt?.trim();
      if (!templateId && !prompt) {
        setState({ status: "failed", result: null, error: "Enter a prompt or choose a template.", startedAt: null });
        return;
      }

      stopInFlight();
      const id = runId;
      const controller = new AbortController();
      abort = controller;
      setState({ status: "running", result: null, error: null, startedAt: now() });

      try {
        const result = await deps.api.generate(
          {
            ...(templateId ? { templateId } : {}),
            ...(prompt ? { prompt } : {}),
            ...(request.model ? { model: request.model } : {}),
            ...(request.schemaVersion ? { schemaVersion: request.schemaVersion } : {}),
          },
          { signal: controller.signal },
        );
        if (id !== runId) {
          return;
        }
        abort = null;

        if (!result.usable) {
          setState({ status: "failed", result: null, error: UNUSABLE_MESSAGE, startedAt: null });
          deps.notifier.warning("No usable blueprint", UNUSABLE_MESSAGE);
          return;
        }

        setState({ status: "succeeded", result, error: null, startedAt: null });
        deps.notifier.success("Blueprint ready", `${result.blueprint.app_name}: ${summarizeBlueprint(result.blueprint)}.`);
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

        const message = userFacingMessage(error);
        setState({ status: "failed", result: null, error: message, startedAt: null });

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
