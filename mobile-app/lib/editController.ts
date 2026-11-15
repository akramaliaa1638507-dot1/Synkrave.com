import {
  isApiError,
  isNothingToFix,
  isRevisionConflict,
  isUnauthenticated,
  isUpgradeRequired,
  userFacingMessage,
  type BlueprintKind,
  type BlueprintView,
  type CallOptions,
  type CreateProjectResult,
  type EditAccepted,
  type EditPreview,
  type EditProjectInput,
  type EditRejected,
  type FixPreview,
  type EditProjectResult,
  type FixProjectInput,
  type FixProjectResult,
  type ProjectView,
} from "./api";
import { diffBlueprints, type DiffLine } from "./blueprintDiff";

/**
 * The chat-edit state machine, with no React so it can be tested alone.
 * hooks/useProjectEdit.ts wraps it for React.
 *
 *   open(generationId)  saves the finished generation as a project (safe to repeat)
 *   load(projectId)     opens a project that already exists (from the projects list)
 *   edit(instruction)   sends one chat edit against the revision the person is looking at
 *   fix(issueIds?)      asks the AI to fix problems found by the blueprint check, against the
 *                       revision the person is looking at (Bug Fixer). Saves at once (the fix
 *                       preview comes in Phase 5 step 5).
 *   ask(instruction)    a chat edit in two steps, like the website: the AI makes a PREVIEW (nothing is
 *                       saved, no credits are taken), then accept(turnId) saves it and takes the
 *                       credits, or reject(turnId) drops it. Each question and its answer is a "turn"
 *                       in `state.turns`. Only one turn may wait for Accept or Reject at a time.
 *   runAgain(turnId)    asks the same question again (after a stale or expired preview)
 *
 * status:
 *   idle      nothing open, or ready for the next edit
 *   opening   saving the generation as a project / loading it
 *   editing   an edit or a fix request is in flight (only one at a time, extra calls are ignored)
 *   failed    `error` holds a message that is safe to show; the project (if any) stays open
 *
 * How failures are routed (the same for edit and fix):
 *   - session no longer valid: reset silently, the session layer handles it
 *   - free plan (upgrade_required): warning toast with a "See plans" button
 *   - stale revision (409): reload the latest version and tell them to repeat the action.
 *     Never auto-retry: the change may no longer make sense.
 *   - nothing to fix (409 nothing_to_fix / issues_not_found, fix only): a warning, nothing charged
 *   - anything else: error toast with the server's message. Failed edits are never charged.
 *   - a no-op (changed: false): a warning, since nothing changed and nothing was charged
 */

/**
 * Where one change request is:
 *   pending    the AI is working on the preview
 *   preview    the result is shown and waits for Accept or Reject (nothing saved, nothing charged)
 *   saving     Accept was pressed and the server is saving
 *   saved      saved as a new version, credits taken
 *   rejected   dropped by the person
 *   unchanged  the AI found nothing to change
 *   stale      the project moved to a newer version first, nothing saved or charged
 *   expired    the preview waited too long, nothing saved or charged
 *   error      something else went wrong
 */
export type TurnStatus = "pending" | "preview" | "saving" | "saved" | "rejected" | "unchanged" | "stale" | "expired" | "error";

/** One question and its answer in the edit chat. Kept in memory only (History keeps the saved ones). */
export interface ChatTurn {
  id: number;
  /** What the person asked. For a fix, the label "Check & fix: N issues". */
  instruction: string;
  /** True for a turn made by Check and fix. "Run again" then asks for a new fix, not a chat edit. */
  isFix?: boolean;
  status: TurnStatus;
  /** The server's id of the preview, needed for Accept and Reject. */
  proposalId?: string;
  summary?: string;
  lines?: DiffLine[];
  fromRevision?: number;
  revision?: number;
  /** The price shown with the preview, then the amount taken once saved. */
  credits?: number;
  error?: string;
  /** A problem with the last Accept or Reject. The preview stays open so the person can try again. */
  notice?: string;
  needsUpgrade?: boolean;
}

export interface EditState {
  status: "idle" | "opening" | "editing" | "failed";
  /** The edit chat of the open project, oldest first. Empty when a project is opened. */
  turns: ChatTurn[];
  projectId: string | null;
  projectName: string | null;
  projectStatus: "active" | "archived" | null;
  kind: BlueprintKind | null;
  /** Null when no project is open, or when it is a legacy blueprint that can't be edited. */
  revision: number | null;
  blueprint: BlueprintView | null;
  error: string | null;
  /**
   * The last successful edit or fix, for a "what changed" line. `source` says which one it was.
   * Cleared on open and on reset.
   */
  lastEdit: { changed: boolean; summary: string; creditsCharged: number; source: "edit" | "fix" } | null;
}

export const INITIAL_EDIT_STATE: EditState = {
  status: "idle",
  turns: [],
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
const WAITING_MESSAGE = "Accept or reject the preview first.";
const FIX_CONFLICT_MESSAGE = "This blueprint changed somewhere else. I loaded the latest version. Run the check again.";

export interface EditApi {
  projects: {
    create(generationId: string, name?: string, options?: CallOptions): Promise<CreateProjectResult>;
    get(projectId: string, options?: CallOptions): Promise<ProjectView>;
    edit(projectId: string, input: EditProjectInput, options?: CallOptions): Promise<EditProjectResult>;
    fix(projectId: string, input: FixProjectInput, options?: CallOptions): Promise<FixProjectResult>;
    previewEdit(projectId: string, input: EditProjectInput, options?: CallOptions): Promise<EditPreview>;
    previewFix(projectId: string, input: FixProjectInput, options?: CallOptions): Promise<FixPreview>;
  };
  acceptEdit(proposalId: string, options?: CallOptions): Promise<EditAccepted>;
  rejectEdit(proposalId: string, options?: CallOptions): Promise<EditRejected>;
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
  /** Sends one chat edit and saves it at once. Ignored while busy. The chat uses ask() instead. */
  edit(instruction: string): Promise<void>;
  /** Asks for a change and shows a preview as a new turn. Ignored while busy or while a preview waits. */
  ask(instruction: string): Promise<void>;
  /**
   * Check and fix as a preview: the AI proposes fixes as a new turn, nothing is saved or charged
   * until accept. Pass issue ids to fix only those. Ignored while busy or while a preview waits.
   */
  askFix(issueIds?: string[]): Promise<void>;
  /** Saves the previewed change of this turn and takes its credits. */
  accept(turnId: number): Promise<void>;
  /** Drops the previewed change of this turn. Nothing was saved or charged. */
  reject(turnId: number): Promise<void>;
  /** Asks the same question again, on the latest version. */
  runAgain(turnId: number): Promise<void>;
  /**
   * Asks the AI to fix problems found by the blueprint check. Pass the chosen issue ids, or
   * nothing to fix the most serious ones first. Costs credits like an edit. Ignored while busy.
   */
  fix(issueIds?: string[]): Promise<void>;
  /** Cancels anything in flight and clears everything. */
  reset(): void;
}

/** What differs between a chat edit and a fix. Everything else is shared in runChange. */
interface ChangeSpec {
  source: "edit" | "fix";
  send(
    projectId: string,
    baseRevision: number,
    model: string | undefined,
    signal: AbortSignal,
  ): Promise<EditProjectResult>;
  noProjectMessage: string;
  successTitle: string;
  noopTitle: string;
  noopFallback: string;
  failTitle: string;
  conflictMessage: string;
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

  /** One paid change to the open project: a chat edit or a fix. Same rules, same failure routing. */
  async function runChange(spec: ChangeSpec): Promise<void> {
    if (state.projectId === null) {
      setState({ ...state, status: "failed", error: spec.noProjectMessage });
      return;
    }
    if (state.revision === null) {
      setState({ ...state, status: "failed", error: LEGACY_NOT_EDITABLE_MESSAGE });
      return;
    }

    if (hasWaitingTurn()) {
      setState({ ...state, status: "failed", error: WAITING_MESSAGE });
      return;
    }

    const projectId = state.projectId;
    const baseRevision = state.revision;
    const model = deps.getModel?.();
    const run = begin("editing");

    try {
      const result = await spec.send(projectId, baseRevision, model, run.signal);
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
        lastEdit: {
          changed: result.changed,
          summary: result.summary,
          creditsCharged: result.creditsCharged,
          source: spec.source,
        },
      });

      if (result.changed) {
        deps.notifier.success(spec.successTitle, result.summary || undefined);
      } else {
        deps.notifier.warning(spec.noopTitle, result.summary || spec.noopFallback);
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
        // Show the newest version so the next action is based on it. If even that fails,
        // keep the old view but make the failure visible.
        try {
          const latest = await deps.api.projects.get(projectId);
          if (run.id !== runId) {
            return;
          }
          setState({ ...state, ...fromProject(latest), status: "failed", error: spec.conflictMessage });
        } catch {
          if (run.id !== runId) {
            return;
          }
          setState({ ...state, status: "failed", error: spec.conflictMessage });
        }
        deps.notifier.warning("Blueprint changed", spec.conflictMessage);
        return;
      }

      if (isNothingToFix(error)) {
        // Not a failure: the server found nothing to do and charged nothing.
        setState({ ...state, status: "idle", error: null });
        deps.notifier.warning("Nothing to fix", userFacingMessage(error));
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
        deps.notifier.error(spec.failTitle, message);
      }
    }
  }

  let turnCounter = 0;

  function hasWaitingTurn(): boolean {
    return state.turns.some((turn) => turn.status === "preview" || turn.status === "saving");
  }

  /** Changes one turn (and optionally the rest of the state) in one step. */
  function patchTurn(id: number, patch: Partial<ChatTurn>, extra: Partial<EditState> = {}): void {
    setState({
      ...state,
      ...extra,
      turns: state.turns.map((turn) => (turn.id === id ? { ...turn, ...patch } : turn)),
    });
  }

  function needsUpgrade(error: unknown): boolean {
    return isUpgradeRequired(error) || (isApiError(error) && error.code === "plan_limit_reached");
  }

  /** After a version conflict: show the newest version so the next try starts from it. */
  async function reloadLatest(projectId: string, runIdAtStart: number): Promise<Partial<EditState> | null> {
    try {
      const latest = await deps.api.projects.get(projectId);
      if (runIdAtStart !== runId) {
        return null;
      }
      return fromProject(latest);
    } catch {
      return {};
    }
  }

  /** The turn label of Check and fix. The server writes the same words into History on Accept. */
  function fixLabel(count: number | undefined): string {
    return count === undefined ? "Check & fix" : `Check & fix: ${count} ${count === 1 ? "issue" : "issues"}`;
  }

  interface PreviewSpec {
    label: string;
    isFix: boolean;
    send(projectId: string, baseRevision: number, model: string | undefined, signal: AbortSignal): Promise<EditPreview>;
  }

  /** One preview (chat edit or fix): a new turn, then the AI's proposal. Nothing is saved or charged. */
  async function startPreview(spec: PreviewSpec): Promise<void> {
    if (state.status === "opening" || state.status === "editing") {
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
    if (hasWaitingTurn()) {
      setState({ ...state, status: "failed", error: WAITING_MESSAGE });
      return;
    }

    const projectId = state.projectId;
    const fromRevision = state.revision;
    const before = state.blueprint;
    const model = deps.getModel?.();
    const id = (turnCounter += 1);
    const run = begin("editing");
    setState({
      ...state,
      turns: [...state.turns, { id, instruction: spec.label, ...(spec.isFix ? { isFix: true } : {}), status: "pending" }],
    });

    try {
      const result = await spec.send(projectId, fromRevision, model, run.signal);
      if (run.id !== runId) {
        return;
      }
      abort = null;

      if (!result.changed || result.proposalId === null) {
        patchTurn(id, { status: "unchanged" }, { status: "idle" });
        return;
      }
      const issueIds = (result as Partial<FixPreview>).issueIds;
      patchTurn(
        id,
        {
          status: "preview",
          proposalId: result.proposalId,
          summary: result.summary,
          lines: diffBlueprints(before, result.blueprint),
          fromRevision,
          revision: result.revision,
          credits: result.credits,
          ...(spec.isFix && issueIds !== undefined ? { instruction: fixLabel(issueIds.length) } : {}),
        },
        { status: "idle" },
      );
    } catch (error) {
      if (run.id !== runId) {
        return;
      }
      abort = null;

      if (isSilent(error)) {
        // Signed out or cancelled: the turn is dropped, there is nothing to show.
        setState({ ...state, status: "idle", turns: state.turns.filter((turn) => turn.id !== id) });
        return;
      }
      if (isRevisionConflict(error)) {
        const latest = await reloadLatest(projectId, run.id);
        if (latest === null) {
          return;
        }
        patchTurn(id, { status: "stale" }, { ...latest, status: "idle" });
        return;
      }
      if (spec.isFix && isNothingToFix(error)) {
        // Not a failure: the server found nothing to do and charged nothing.
        patchTurn(id, { status: "unchanged" }, { status: "idle" });
        return;
      }
      patchTurn(
        id,
        { status: "error", error: userFacingMessage(error), needsUpgrade: needsUpgrade(error) },
        { status: "idle" },
      );
    }
  }

  const controller: EditController = {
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

      await runChange({
        source: "edit",
        send: (projectId, baseRevision, model, signal) =>
          deps.api.projects.edit(
            projectId,
            { instruction: text, baseRevision, ...(model ? { model } : {}) },
            { signal },
          ),
        noProjectMessage: "Save this blueprint as a project before editing it.",
        successTitle: "Blueprint updated",
        noopTitle: "Nothing changed",
        noopFallback: "That didn't change the blueprint, so no credits were used.",
        failTitle: "Edit failed",
        conflictMessage: CONFLICT_MESSAGE,
      });
    },

    async ask(instruction) {
      const text = instruction.trim();
      if (state.status !== "opening" && state.status !== "editing" && text.length === 0) {
        setState({ ...state, status: "failed", error: "Tell me what you'd like to change." });
        return;
      }
      await startPreview({
        label: text,
        isFix: false,
        send: (projectId, baseRevision, model, signal) =>
          deps.api.projects.previewEdit(projectId, { instruction: text, baseRevision, ...(model ? { model } : {}) }, { signal }),
      });
    },

    async askFix(issueIds) {
      await startPreview({
        label: fixLabel(issueIds !== undefined && issueIds.length > 0 ? issueIds.length : undefined),
        isFix: true,
        send: (projectId, baseRevision, model, signal) =>
          deps.api.projects.previewFix(
            projectId,
            {
              baseRevision,
              ...(issueIds !== undefined && issueIds.length > 0 ? { issueIds } : {}),
              ...(model ? { model } : {}),
            },
            { signal },
          ),
      });
    },

    async accept(turnId) {
      const turn = state.turns.find((item) => item.id === turnId);
      if (
        turn === undefined ||
        turn.status !== "preview" ||
        turn.proposalId === undefined ||
        state.status === "opening" ||
        state.status === "editing"
      ) {
        return;
      }
      const projectId = state.projectId;
      const run = begin("editing");
      patchTurn(turnId, { status: "saving", notice: undefined });

      try {
        const result = await deps.api.acceptEdit(turn.proposalId, { signal: run.signal });
        if (run.id !== runId) {
          return;
        }
        abort = null;
        patchTurn(
          turnId,
          { status: "saved", revision: result.revision, credits: result.creditsCharged },
          {
            status: "idle",
            error: null,
            kind: result.kind as BlueprintKind,
            revision: result.revision,
            blueprint: result.blueprint as BlueprintView,
            lastEdit: {
              changed: true,
              summary: result.summary,
              creditsCharged: result.creditsCharged,
              source: turn.isFix === true ? "fix" : "edit",
            },
          },
        );
        deps.notifier.success(turn.isFix === true ? "Blueprint fixed" : "Blueprint updated", result.summary || undefined);
      } catch (error) {
        if (run.id !== runId) {
          return;
        }
        abort = null;

        if (isApiError(error)) {
          if (error.code === "revision_conflict" && projectId !== null) {
            const latest = await reloadLatest(projectId, run.id);
            if (latest === null) {
              return;
            }
            patchTurn(turnId, { status: "stale" }, { ...latest, status: "idle" });
            return;
          }
          if (error.code === "proposal_expired") {
            patchTurn(turnId, { status: "expired" }, { status: "idle" });
            return;
          }
          if (
            error.code === "proposal_rejected" ||
            error.code === "proposal_not_found" ||
            error.code === "proposal_already_accepted"
          ) {
            patchTurn(turnId, { status: "error", error: error.message }, { status: "idle" });
            return;
          }
        }
        // The server put the preview back to open, so Accept can be pressed again.
        patchTurn(
          turnId,
          isSilent(error)
            ? { status: "preview" }
            : { status: "preview", notice: userFacingMessage(error), needsUpgrade: needsUpgrade(error) },
          { status: "idle" },
        );
      }
    },

    async reject(turnId) {
      const turn = state.turns.find((item) => item.id === turnId);
      if (
        turn === undefined ||
        turn.status !== "preview" ||
        turn.proposalId === undefined ||
        state.status === "opening" ||
        state.status === "editing"
      ) {
        return;
      }
      const run = begin("editing");
      try {
        await deps.api.rejectEdit(turn.proposalId, { signal: run.signal });
        if (run.id !== runId) {
          return;
        }
        abort = null;
        patchTurn(turnId, { status: "rejected", notice: undefined }, { status: "idle" });
      } catch (error) {
        if (run.id !== runId) {
          return;
        }
        abort = null;
        patchTurn(turnId, isSilent(error) ? {} : { notice: userFacingMessage(error) }, { status: "idle" });
      }
    },

    async runAgain(turnId) {
      const turn = state.turns.find((item) => item.id === turnId);
      if (turn === undefined) {
        return;
      }
      if (turn.isFix === true) {
        await controller.askFix();
      } else {
        await controller.ask(turn.instruction);
      }
    },

    async fix(issueIds) {
      if (state.status === "opening" || state.status === "editing") {
        return;
      }

      await runChange({
        source: "fix",
        send: (projectId, baseRevision, model, signal) =>
          deps.api.projects.fix(
            projectId,
            {
              baseRevision,
              ...(issueIds !== undefined && issueIds.length > 0 ? { issueIds } : {}),
              ...(model ? { model } : {}),
            },
            { signal },
          ),
        noProjectMessage: "Save this blueprint as a project before fixing it.",
        successTitle: "Blueprint fixed",
        noopTitle: "Nothing changed",
        noopFallback: "The AI didn't change the blueprint, so no credits were used.",
        failTitle: "Fix failed",
        conflictMessage: FIX_CONFLICT_MESSAGE,
      });
    },

    reset() {
      stopInFlight();
      setState(INITIAL_EDIT_STATE);
    },
  };
  return controller;
}
