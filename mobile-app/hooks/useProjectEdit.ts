import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { useToast } from "@/components/ui/Toast";
import { api } from "@/lib/api";
import { createEditController, type EditController, type EditState } from "@/lib/editController";

/**
 * React access to chat edits.
 *
 *   const editing = useProjectEdit({ onUpgrade: openPlans, getModel: () => selectedModelId });
 *   await editing.open(generationId);        // once the blueprint is on screen
 *   await editing.load(projectId);           // or open a saved project (project screen)
 *   await editing.ask("Add a pricing page");  // a preview turn; then accept(turnId) or reject(turnId)
 *   await editing.edit("Add a pricing page"); // old way: saves at once
 *   await editing.fix();                     // fix the problems the blueprint check found
 *   editing.state.blueprint                  // the latest version, show this
 *   editing.state.revision                   // null means a legacy blueprint: hide the edit box
 *
 * Free-plan people can open a project (saving is free) but their first edit gets an
 * upgrade_required warning with a "See plans" button. The state machine lives in
 * lib/editController.ts.
 */

export interface UseProjectEditOptions {
  /** Called when the free-plan warning's "See plans" button is pressed. */
  onUpgrade: () => void;
  /** The AI engine id to send with each edit. Omit to use the server default. */
  getModel?: () => string | undefined;
}

export interface UseProjectEdit {
  state: EditState;
  open: (generationId: string) => Promise<void>;
  load: (projectId: string) => Promise<void>;
  edit: (instruction: string) => Promise<void>;
  /** Asks for a change and shows a preview. Nothing is saved until accept. */
  ask: (instruction: string) => Promise<void>;
  accept: (turnId: number) => Promise<void>;
  reject: (turnId: number) => Promise<void>;
  runAgain: (turnId: number) => Promise<void>;
  /** Check and fix as a preview turn. Nothing is saved until accept. */
  askFix: (issueIds?: string[]) => Promise<void>;
  /** Fixes problems found by the blueprint check. Pass issue ids to fix only those. */
  fix: (issueIds?: string[]) => Promise<void>;
  reset: () => void;
}

export function useProjectEdit(options: UseProjectEditOptions): UseProjectEdit {
  const toast = useToast();
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const controllerRef = useRef<EditController | null>(null);
  if (controllerRef.current === null) {
    controllerRef.current = createEditController({
      api,
      notifier: {
        success: (title, message) => toast.success(title, message),
        warning: (title, message, opts) => toast.warning(title, message, opts),
        error: (title, message) => toast.error(title, message),
      },
      onUpgrade: () => optionsRef.current.onUpgrade(),
      getModel: () => optionsRef.current.getModel?.(),
    });
  }
  const controller = controllerRef.current;

  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);

  // An edit must not outlive the screen that started it.
  useEffect(() => () => controller.reset(), [controller]);

  const open = useCallback((generationId: string) => controller.open(generationId), [controller]);
  const load = useCallback((projectId: string) => controller.load(projectId), [controller]);
  const edit = useCallback((instruction: string) => controller.edit(instruction), [controller]);
  const ask = useCallback((instruction: string) => controller.ask(instruction), [controller]);
  const accept = useCallback((turnId: number) => controller.accept(turnId), [controller]);
  const reject = useCallback((turnId: number) => controller.reject(turnId), [controller]);
  const runAgain = useCallback((turnId: number) => controller.runAgain(turnId), [controller]);
  const askFix = useCallback((issueIds?: string[]) => controller.askFix(issueIds), [controller]);
  const fix = useCallback((issueIds?: string[]) => controller.fix(issueIds), [controller]);
  const reset = useCallback(() => controller.reset(), [controller]);

  return { state, open, load, edit, ask, accept, reject, runAgain, askFix, fix, reset };
}
