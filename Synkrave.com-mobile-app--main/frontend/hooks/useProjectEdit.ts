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
 *   await editing.edit("Add a pricing page");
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
  const fix = useCallback((issueIds?: string[]) => controller.fix(issueIds), [controller]);
  const reset = useCallback(() => controller.reset(), [controller]);

  return { state, open, load, edit, fix, reset };
}
