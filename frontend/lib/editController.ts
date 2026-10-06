import {
  isApiError,
  isRevisionConflict,
  isUnauthenticated,
  isUpgradeRequired,
  userFacingMessage,
  type BlueprintKind,
  type BlueprintView,
  type CallOptions,
  type CreateProjectResult,
  type EditProjectInput,
  type EditProjectResult,
  type ProjectView,
} from "./api";

/**
 * The chat-edit state machine, with no React so it can be tested alone.
 * hooks/useProjectEdit.ts wraps it for React.
 *
 *   open(generationId)  saves the finished generation as a project (safe to repeat)
 *   load(projectId)     opens a project that already exists (from the projects list)
 *   edit(instruction)   sends one chat edit against the revision the person is looking at
 *
 * status:
 *   idle      nothing open, or ready for the next edit
 *   opening   saving the generation as a project / loading it
 *   editing   an edit request is in flight (only one at a time, extra calls are ignored)
 *   failed    `error` holds a message that is safe to show; the project (if any) stays open
 *
 * How failures are routed:
 *   - session no longer valid: reset silently, the session layer handles it
 *   - free plan (upgrade_required): warning toast with a "See plans" button
 *   - stale revision (409): reload the latest version, keep the person's text out of it, and
 *     tell them to repeat the request. Never auto-retry: the change may no longer make sense.
 *   - anything else: error toast with the server's message. Failed edits are never charged.
 *   - a no-op (changed: false): a warning, since nothing changed and nothing was charged
 */

export interface EditState {
  status: "idle" | "opening" | "editing" | "failed";
  projectId: string | null;
  projectName: string | null;
  projectStatus: "active" | "archived" | null;
  kind: BlueprintKind | null;
  /** Null when no project is open, or when it is a legacy blueprint that can't be edited. */
  revision: number | null;
  blueprint: BlueprintView | null;
  error: string | null;
  /** The last successful edit, for a "what changed" line. Cleared on open and on reset. */
  lastEdit: { changed: boolean; summary: string; creditsCharged: number } | null;
}

export const INITIAL_EDIT_STATE: EditState = {
  status: "idle",
  projectId: null,
  projectName: null,
  projectStatus: null,
  kind: null,
  revision: null,
  blueprint: null,
  error: null,
  lastEdit: null,
};

export const LEGACY_NOT_EDITABLE_MESSAGE =
  "This blueprint was made with an older version of Synkrave and can't be edited by chat. Generate a new one to use chat edits.";
const CONFLICT_MESSAGE = "This blueprint changed somewhere else. I loaded the latest version. Please repeat your request.";

export interface EditApi {
  projects: {
    create(generationId: string, name?: string, options?: CallOptions): Promise<CreateProjectResult>;
    get(projectId: string, options?: CallOptions): Promise<ProjectView>;
    edit(projectId: string, input: EditProjectInput, options?: CallOptions): Promise<EditProjectResult>;
  };
}

export interface EditNotifier {
  success(title: string, message?: string): void;
  warning(
    title: string,
    message?: string,
    options?: { action?: { label: string; onPress: () => void } },
  ): void;
  error(title: string, message?: string): void;
}

export interface EditControllerDeps {
  api: EditApi;
  notifier: EditNotifier;
  /** When set, the free-plan warning gets a "See plans" button that calls this. */
  onUpgrade?: () => void;
  /** The AI engine id to send with each edit. Omit to use the server default. */
  getModel?: () => string | undefined;
}

export interface EditController {
  getState(): EditState;
  subscribe(listener: () => void): () => void;
  /** Saves a finished generation as a project and opens it. Ignored while busy. */
  open(generationId: string): Promise<void>;
  /** Opens an existing project by id. Ignored while busy. */
  load(projectId: string): Promise<void>;
  /** Sends one chat edit. Ignored while busy. */
  edit(instruction: string): Promise<void>;
  /** Cancels anything in flight and clears everything. */
  reset(): void;
}

function fromProject(
  project: ProjectView,
): Pick<EditState, "projectId" | "projectName" | "projectStatus" | "kind" | "revision" | "blueprint"> {
  return {
    projectId: project.id,
    projectName: project.name,
    projectStatus: project.status,
    kind: project.kind,
    revision: project.revision,
    blueprint: project.blueprint,
  };
}

export function createEditController(deps: EditControllerDeps): EditController {
  const listeners = new Set<() => void>();
  let state: EditState = INITIAL_EDIT_STATE;
  let runId = 0;
  let abort: AbortController | null = null;

  function setState(next: EditState): void {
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

  function begin(status: "opening" | "editing"): { id: number; signal: AbortSignal } {
    stopInFlight();
    const controller = new AbortController();
    abort = controller;
    setState({ ...state, status, error: null });
    return { id: runId, signal: controller.signal };
  }

  /** Returns true when the error was a sign-out or a cancel, which need no message. */
  function isSilent(error: unknown): boolean {
    return (isApiError(error) && error.code === "aborted") || isUnauthenticated(error);
  }

  return {
    getState: () => state,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    async open(generationId) {
      if (state.status === "opening" || state.status === "editing") {
        return;
      }
      const run = begin("opening");
      try {
        const { project } = await deps.api.projects.create(generationId, undefined, { signal: run.signal });
        if (run.id !== runId) {
          return;
        }
        abort = null;
        setState({ ...INITIAL_EDIT_STATE, ...fromProject(project) });
      } catch (error) {
        if (run.id !== runId) {
          return;
        }
        abort = null;
        if (isSilent(error)) {
          setState(INITIAL_EDIT_STATE);
          return;
        }
        const message = userFacingMessage(error);
        setState({ ...INITIAL_EDIT_STATE, status: "failed", error: message });
        deps.notifier.error("Couldn't open for editing", message);
      }
    },

    async load(projectId) {
      if (state.status === "opening" || state.status === "editing") {
        return;
      }
      const run = begin("opening");
      try {
        const project = await deps.api.projects.get(projectId, { signal: run.signal });
        if (run.id !== runId) {
          return;
        }
        abort = null;
        setState({ ...INITIAL_EDIT_STATE, ...fromProject(project) });
      } catch (error) {
        if (run.id !== runId) {
          return;
        }
        abort = null;
        if (isSilent(error)) {
          setState(INITIAL_EDIT_STATE);
          return;
        }
        const message = userFacingMessage(error);
        setState({ ...INITIAL_EDIT_STATE, status: "failed", error: message });
        deps.notifier.error("Couldn't load project", message);
      }
    },

    async edit(instruction) {
      if (state.status === "opening" || state.status === "editing") {
        return;
      }
      const text = instruction.trim();
      if (text.length === 0) {
        setState({ ...state, status: "failed", error: "Tell me what you'd like to change." });
        return;
      }
      if (state.projectId === null) {
        setState({ ...state, status: "failed", error: "Save this blueprint as a project before editing it." });
        return;
      }
      if (state.revision === null) {
        setState({ ...state, status: "failed", error: LEGACY_NOT_EDITABLE_MESSAGE });
        return;
      }

      const projectId = state.projectId;
      const baseRevision = state.revision;
      const model = deps.getModel?.();
      const run = begin("editing");

      try {
        const result = await deps.api.projects.edit(
          projectId,
          { instruction: text, baseRevision, ...(model ? { model } : {}) },
          { signal: run.signal },
        );
        if (run.id !== runId) {
          return;
        }
        abort = null;

        setState({
          ...state,
          status: "idle",
          error: null,
          kind: result.kind,
          revision: result.revision,
          blueprint: result.blueprint,
          lastEdit: { changed: result.changed, summary: result.summary, creditsCharged: result.creditsCharged },
        });

        if (result.changed) {
          deps.notifier.success("Blueprint updated", result.summary || undefined);
        } else {
          deps.notifier.warning(
            "Nothing changed",
            result.summary || "That didn't change the blueprint, so no credits were used.",
          );
        }
      } catch (error) {
        if (run.id !== runId) {
          return;
        }
        abort = null;

        if (isSilent(error)) {
          setState({ ...state, status: "idle", error: null });
          return;
        }

        if (isRevisionConflict(error)) {
          // Show the newest version so the next edit is based on it. If even that fails,
          // keep the old view but make the failure visible.
          try {
            const latest = await deps.api.projects.get(projectId);
            if (run.id !== runId) {
              return;
            }
            setState({ ...state, ...fromProject(latest), status: "failed", error: CONFLICT_MESSAGE });
          } catch {
            if (run.id !== runId) {
              return;
            }
            setState({ ...state, status: "failed", error: CONFLICT_MESSAGE });
          }
          deps.notifier.warning("Blueprint changed", CONFLICT_MESSAGE);
          return;
        }

        const message = userFacingMessage(error);
        setState({ ...state, status: "failed", error: message });

        if (isUpgradeRequired(error)) {
          const onUpgrade = deps.onUpgrade;
          deps.notifier.warning(
            "Upgrade required",
            message,
            onUpgrade ? { action: { label: "See plans", onPress: onUpgrade } } : undefined,
          );
        } else {
          deps.notifier.error("Edit failed", message);
        }
      }
    },

    reset() {
      stopInFlight();
      setState(INITIAL_EDIT_STATE);
    },
  };
}
