"use client";

import { ArrowLeft, Download, GitBranch, LoaderCircle, Rocket } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { BlueprintCard } from "@/components/project/blueprint-card";
import { CheckPanel } from "@/components/project/check-panel";
import { DiagramView } from "@/components/project/diagram-view";
import { EditBar, EditChat, type ChatTurn } from "@/components/project/edit-chat";
import { GitSheet } from "@/components/project/git-sheet";
import { HistoryPanel } from "@/components/project/history-panel";
import { VercelSheet } from "@/components/project/vercel-sheet";
import { TAB_PANEL_ID, TabBar, tabDomId, type TabItem } from "@/components/project/project-tabs";
import { Button } from "@/components/ui/button";
import { useGitPush } from "@/hooks/use-git-push";
import { usePreviewFix, useProjectCheck } from "@/hooks/use-project-check";
import { useAcceptEdit, usePreviewEdit, useRejectEdit } from "@/hooks/use-project-edit";
import { useVercelPreview } from "@/hooks/use-vercel-preview";
import { useProject, useRestoreProject } from "@/hooks/use-project";
import { ApiError, isTransient } from "@/lib/api/client";
import { describeApiError } from "@/lib/api/describe-error";
import { FIX_BATCH_SIZE } from "@/lib/api/project-check";
import { fetchProjectZip, saveBlob } from "@/lib/api/project-detail";
import type { EditPreview } from "@/lib/api/project-edit";
import { slugify } from "@/lib/blueprint-view";
import { diffBlueprints } from "@/lib/blueprint-diff";

/**
 * One saved project. Header: back arrow, name, version badge, Preview (website projects only), Git, Export (ZIP). Five tabs:
 *   Diagram  the blueprint as cards (components/project/diagram-view.tsx)
 *   Details  the local schema check, the JSON, Download and Copy (components/project/blueprint-card.tsx)
 *   History  the chat edits saved so far (components/project/history-panel.tsx)
 *   Check    the server's free health check, with "Fix with AI" (components/project/check-panel.tsx)
 *   Changes  this visit's chat edits and what each one changed (components/project/edit-chat.tsx)
 * At the bottom: "Ask for a change". Sending one opens the Changes tab, and the tab can be opened
 * again later. A change is two steps. First a preview: the model runs, the answer shows what would
 * change and the price, and nothing is saved or charged. Then Accept (saves, takes the credits) or
 * Reject (drops it). While a preview waits, the bar asks the person to decide first. If the project
 * moved to a newer version in the meantime, or the preview expired, the answer says so and offers
 * "Run again". Check and fix uses the same two steps: "Fix with AI" opens the Changes tab with a
 * preview card, and Accept saves it, after which the check runs again. Preview opens a sheet
 * (components/project/vercel-sheet.tsx) that connects Vercel and deploys the saved blueprint. The
 * deploy state lives here, so it keeps being checked while the sheet is closed. Git opens a sheet
 * (components/project/git-sheet.tsx) that connects GitHub or Bitbucket and pushes the saved
 * blueprint to a repository. Its state lives here too. Nothing from the plan is left to build.
 */
type Tab = "diagram" | "details" | "history" | "check" | "changes";

/** The turn label of Check and fix. The server writes the same words into History on Accept. */
function fixLabel(count: number | undefined): string {
  if (count === undefined) return "Check & fix";
  return `Check & fix: ${count} ${count === 1 ? "issue" : "issues"}`;
}

/** What a finished preview (chat edit or fix) does to its turn. */
function previewPatch(result: EditPreview, before: unknown, fromRevision: number): Partial<ChatTurn> {
  if (!result.changed || result.proposalId === null) return { status: "unchanged" };
  return {
    status: "preview",
    proposalId: result.proposalId,
    summary: result.summary,
    lines: diffBlueprints(before, result.blueprint),
    fromRevision,
    revision: result.revision,
    credits: result.credits,
  };
}

/** What a failed preview (chat edit or fix) does to its turn. */
function previewErrorPatch(error: unknown): Partial<ChatTurn> {
  if (error instanceof ApiError && error.code === "revision_conflict") return { status: "stale" };
  return {
    status: "error",
    error: describeApiError(error),
    needsUpgrade: error instanceof ApiError && (error.code === "upgrade_required" || error.code === "plan_limit_reached"),
  };
}

export function ProjectScreen({ userId, projectId }: { userId: string; projectId: string }) {
  const project = useProject(userId, projectId);
  const restore = useRestoreProject(userId, projectId);
  const preview = usePreviewEdit(userId, projectId);
  const accept = useAcceptEdit(userId, projectId);
  const reject = useRejectEdit();
  const previewFix = usePreviewFix(userId, projectId);
  const [vercelOpen, setVercelOpen] = useState(false);
  const vercel = useVercelPreview(userId, projectId, vercelOpen);
  const [gitOpen, setGitOpen] = useState(false);
  const git = useGitPush(userId, projectId, gitOpen);
  const [zipBusy, setZipBusy] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);
  const [tabChoice, setTabChoice] = useState<Tab>("diagram");
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const nextTurnId = useRef(1);

  const data = project.data;
  // The older format has no diagram, so it opens on Details.
  const tab: Tab = data !== undefined && data.kind === null && tabChoice === "diagram" ? "details" : tabChoice;

  // The check is asked for while its tab is open, and also once a fix was started, so that an
  // Accept runs it again straight away.
  const checkSupported = data !== undefined && data.kind !== null;
  const check = useProjectCheck(userId, projectId, checkSupported && (tab === "check" || turns.some((turn) => turn.isFix === true)));

  const downloadZip = async () => {
    if (zipBusy || data === undefined) return;
    setZipBusy(true);
    setZipError(null);
    try {
      const file = await fetchProjectZip(data.id);
      saveBlob(file, `${slugify(data.name)}.zip`);
    } catch (error) {
      setZipError(`Couldn't download the ZIP. ${describeApiError(error)}`);
    } finally {
      setZipBusy(false);
    }
  };

  const busy = preview.isPending || previewFix.isPending || accept.isPending || reject.isPending;
  const waitingTurn = turns.find((turn) => turn.status === "preview" || turn.status === "saving");

  const patchTurn = (id: number, patch: Partial<ChatTurn>) =>
    setTurns((current) => current.map((turn) => (turn.id === id ? { ...turn, ...patch } : turn)));

  const send = (instruction: string) => {
    if (data === undefined || data.revision === null || busy || waitingTurn !== undefined) return;
    const id = nextTurnId.current;
    nextTurnId.current += 1;
    const before = data.blueprint;
    const fromRevision = data.revision;
    setTurns((current) => [...current, { id, instruction, status: "pending" }]);
    setTabChoice("changes");
    preview.mutate(
      { instruction, baseRevision: fromRevision },
      {
        onSuccess: (result) => patchTurn(id, previewPatch(result, before, fromRevision)),
        onError: (error) => patchTurn(id, previewErrorPatch(error)),
      },
    );
  };

  /**
   * Check and fix: asks the server for a fix preview of the project as it is now. The server finds
   * the problems itself, so only the version is sent. `count` is how many problems the check on
   * screen showed (for the label); the server's answer replaces it.
   */
  const startFix = (count?: number) => {
    if (data === undefined || data.revision === null || busy || waitingTurn !== undefined) return;
    const id = nextTurnId.current;
    nextTurnId.current += 1;
    const before = data.blueprint;
    const fromRevision = data.revision;
    setTurns((current) => [...current, { id, instruction: fixLabel(count), isFix: true, status: "pending" }]);
    setTabChoice("changes");
    previewFix.mutate(
      { baseRevision: fromRevision },
      {
        onSuccess: (result) =>
          patchTurn(id, { ...previewPatch(result, before, fromRevision), instruction: fixLabel(result.issueIds.length) }),
        onError: (error) => patchTurn(id, previewErrorPatch(error)),
      },
    );
  };

  /** The Fix with AI button. Nothing runs when the check on screen is out of date or found no problems. */
  const fixFromCheck = () => {
    const report = check.data;
    if (report === undefined || report.total === 0 || data === undefined || report.revision !== data.revision) return;
    startFix(Math.min(report.total, FIX_BATCH_SIZE));
  };

  const acceptTurn = (id: number) => {
    const turn = turns.find((item) => item.id === id);
    if (turn === undefined || turn.status !== "preview" || turn.proposalId === undefined || busy) return;
    patchTurn(id, { status: "saving", notice: undefined });
    accept.mutate(turn.proposalId, {
      onSuccess: (result) => patchTurn(id, { status: "saved", revision: result.revision, credits: result.creditsCharged }),
      onError: (error) => {
        if (error instanceof ApiError) {
          if (error.code === "revision_conflict") return patchTurn(id, { status: "stale" });
          if (error.code === "proposal_expired") return patchTurn(id, { status: "expired" });
          if (error.code === "proposal_rejected" || error.code === "proposal_not_found" || error.code === "proposal_already_accepted") {
            return patchTurn(id, { status: "error", error: error.message });
          }
        }
        // The server put the preview back to open, so the person can press Accept again.
        patchTurn(id, {
          status: "preview",
          notice: describeApiError(error),
          needsUpgrade: error instanceof ApiError && error.code === "plan_limit_reached",
        });
      },
    });
  };

  const rejectTurn = (id: number) => {
    const turn = turns.find((item) => item.id === id);
    if (turn === undefined || turn.status !== "preview" || turn.proposalId === undefined || busy) return;
    reject.mutate(turn.proposalId, {
      onSuccess: () => patchTurn(id, { status: "rejected", notice: undefined }),
      onError: (error) => patchTurn(id, { notice: describeApiError(error) }),
    });
  };

  const runAgain = (id: number) => {
    const turn = turns.find((item) => item.id === id);
    if (turn === undefined) return;
    if (turn.isFix === true) startFix();
    else send(turn.instruction);
  };

  const notFound = project.error instanceof ApiError && project.error.status === 404;
  const archived = data !== undefined && data.status === "archived";
  const editBlockedReason =
    data === undefined
      ? "Loading the project..."
      : archived
        ? "Restore the project to ask for changes."
        : data.kind === null || data.revision === null
          ? "Projects in the older format can't be changed by chat."
          : waitingTurn !== undefined
            ? "Accept or reject the preview first."
            : null;

  const fixBlockedReason = archived
    ? "Restore the project to fix it."
    : waitingTurn !== undefined
      ? "Accept or reject the preview first."
      : busy
        ? "Working on it..."
        : check.isFetching || (check.data !== undefined && check.data.revision !== data?.revision)
          ? "Checking the latest version..."
          : null;

  const tabs: TabItem<Tab>[] = [
    { id: "diagram", label: "Diagram", disabled: data !== undefined && data.kind === null },
    { id: "details", label: "Details" },
    { id: "history", label: "History" },
    { id: "check", label: "Check" },
    { id: "changes", label: "Changes" },
  ];

  return (
    <div className="flex flex-col gap-4 pb-2">
      <div className="flex items-center gap-3">
        <Link
          href="/projects"
          aria-label="Back to my projects"
          className="flex size-10 shrink-0 items-center justify-center rounded-md outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft aria-hidden="true" className="size-[22px]" />
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-[22px] font-bold tracking-tight">{data?.name ?? "Project"}</h1>
        {data !== undefined && data.revision !== null && (
          <span className="shrink-0 rounded-full border px-2 py-0.5 text-xs text-muted-foreground">v{data.revision}</span>
        )}
        {data !== undefined && data.kind === "website" && (
          <Button variant="outline" size="sm" onClick={() => setVercelOpen(true)} aria-label="Preview on Vercel">
            {vercel.working || vercel.building ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <Rocket aria-hidden="true" className="size-4" />
            )}
            <span className="max-sm:sr-only">Preview</span>
          </Button>
        )}
        {data !== undefined && (
          <Button variant="outline" size="sm" onClick={() => setGitOpen(true)} aria-label="Push to Git">
            {git.pushing !== null ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <GitBranch aria-hidden="true" className="size-4" />
            )}
            <span className="max-sm:sr-only">Git</span>
          </Button>
        )}
        {data !== undefined && (
          <Button variant="outline" size="sm" onClick={() => void downloadZip()} disabled={zipBusy} aria-label="Download project as ZIP">
            {zipBusy ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <Download aria-hidden="true" className="size-4" />
            )}
            <span className="max-sm:sr-only">Export</span>
          </Button>
        )}
      </div>

      {zipError !== null && (
        <p role="status" className="text-sm text-destructive">
          {zipError}
        </p>
      )}

      {project.isPending && (
        <div className="flex justify-center py-6" aria-busy="true">
          <LoaderCircle aria-hidden="true" className="size-6 animate-spin text-brand" />
        </div>
      )}

      {project.isError && data === undefined && (
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
          <p className="text-sm text-destructive">{notFound ? "This project was not found." : describeApiError(project.error)}</p>
          {notFound ? (
            <Button asChild>
              <Link href="/projects">Go to my projects</Link>
            </Button>
          ) : (
            isTransient(project.error) && (
              <Button onClick={() => void project.refetch()} disabled={project.isFetching}>
                Try again
              </Button>
            )
          )}
        </div>
      )}

      {archived && (
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">This project is archived. Restore it to edit it.</p>
          <Button onClick={() => restore.mutate()} disabled={restore.isPending}>
            {restore.isPending && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
            Restore
          </Button>
          {restore.isError && (
            <p role="status" className="text-sm text-destructive">
              Couldn&apos;t restore the project. {describeApiError(restore.error)}
            </p>
          )}
        </div>
      )}

      {data !== undefined && (
        <>
          <TabBar tabs={tabs} active={tab} onChange={setTabChoice} label="Project views" />
          <div
            id={TAB_PANEL_ID}
            role="tabpanel"
            aria-labelledby={tabDomId(tab)}
            tabIndex={0}
            className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {tab === "diagram" ? (
              <DiagramView blueprint={data.blueprint} kind={data.kind} />
            ) : tab === "details" ? (
              <BlueprintCard project={data} />
            ) : tab === "history" ? (
              <HistoryPanel userId={userId} projectId={projectId} />
            ) : tab === "check" ? (
              <CheckPanel check={check} supported={checkSupported} onFix={fixFromCheck} fixBlockedReason={fixBlockedReason} />
            ) : (
              <EditChat
                turns={turns}
                onAccept={acceptTurn}
                onReject={rejectTurn}
                onRunAgain={runAgain}
                locked={busy || project.isFetching}
                latestRevision={data.revision}
              />
            )}
          </div>
        </>
      )}

      <EditBar userId={userId} projectId={projectId} onSend={send} busy={busy} disabledReason={editBlockedReason} />

      {data !== undefined && <GitSheet open={gitOpen} onOpenChange={setGitOpen} projectName={data.name} git={git} />}
      {data !== undefined && data.kind === "website" && <VercelSheet open={vercelOpen} onOpenChange={setVercelOpen} vercel={vercel} />}
    </div>
  );
}
