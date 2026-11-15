import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { useToast } from "@/components/ui/Toast";
import { api, type StartGenerationInput } from "@/lib/api";
import {
  createGenerationController,
  type GenerationController,
  type GenerationState,
} from "@/lib/generationController";

/**
 * React access to blueprint generation.
 *
 *   const generation = useBlueprintGeneration(openPlans);
 *   generation.run({ templateId, prompt, kind });
 *   generation.state.status   // "idle" | "running" | "succeeded" | "failed"
 *
 * `onUpgrade` is called when a plan-limit toast's "See plans" button is pressed.
 * The state machine itself lives in lib/generationController.ts.
 */

export interface UseBlueprintGeneration {
  state: GenerationState;
  run: (request: StartGenerationInput) => Promise<void>;
  cancel: () => void;
  reset: () => void;
}

export function useBlueprintGeneration(onUpgrade: () => void): UseBlueprintGeneration {
  const toast = useToast();
  const onUpgradeRef = useRef(onUpgrade);
  onUpgradeRef.current = onUpgrade;

  const controllerRef = useRef<GenerationController | null>(null);
  if (controllerRef.current === null) {
    controllerRef.current = createGenerationController({
      api,
      notifier: {
        success: (title, message) => toast.success(title, message),
        warning: (title, message, options) => toast.warning(title, message, options),
        error: (title, message) => toast.error(title, message),
      },
      onUpgrade: () => onUpgradeRef.current(),
    });
  }
  const controller = controllerRef.current;

  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);

  // A run must not outlive the screen that started it.
  useEffect(() => () => controller.reset(), [controller]);

  const run = useCallback((request: StartGenerationInput) => controller.run(request), [controller]);
  const cancel = useCallback(() => controller.cancel(), [controller]);
  const reset = useCallback(() => controller.reset(), [controller]);

  return { state, run, cancel, reset };
}
