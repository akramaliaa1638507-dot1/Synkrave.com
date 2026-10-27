"use client";

import { ArrowLeft, Download, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { BlueprintCard } from "@/components/project/blueprint-card";
import { CheckPanel } from "@/components/project/check-panel";
import { DiagramView } from "@/components/project/diagram-view";
import { EditBar, EditChat, type ChatTurn } from "@/components/project/edit-chat";
import { HistoryPanel } from "@/components/project/history-panel";
import { Button } from "@/components/ui/button";
import { useEditProject } from "@/hooks/use-project-edit";
import { useProject, useRestoreProject } from "@/hooks/use-project";
import { ApiError, isTransient } from "@/lib/api/client";
import { describeApiError } from "@/lib/api/describe-error";
import { fetchProjectZip, saveBlob } from "@/lib/api/project-detail";
import { slugify } from "@/lib/blueprint-view";
import { diffBlueprints } from "@/lib/blueprint-diff";
import { cn } from "@/lib/utils";

/**
 * One saved project. Header: back arrow, name, version badge, Export (ZIP). Four tabs:
 *   Diagram  the blueprint as cards (components/project/diagram-view.tsx)
 *   Details  the schema check, the JSON, Download and Copy (components/project/blueprint-card.tsx)
 *   History  the chat edits saved so far (components/project/history-panel.tsx)
 *   Check    the schema check as a list (components/project/check-panel.tsx)
 * At the bottom: "Ask for a change". The server applies a chat edit and charges for it straight
 * away (there is no preview and no Accept/Reject on the server yet), so the answer shows what
 * changed, the saved version and the credits used. NOT built yet: Check and fix, Preview on Vercel,
 * and the Git push sheet.
 */
type Tab = "diagram" | "details" | "history" | "check";

function TabButton({ label, active, disabled = false, onClick }: { label: string; active: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "-mb-px shrink-0 border-b-2 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40",
        active ? "border-foreground font-medium" : "border-transparent text-muted-foreground",
      )}
    >
      {label}
    </button>
  );
}

export function ProjectScreen({ userId, projectId }: { userId: string; projectId: string }) {
  const project = useProject(userId, projectId);
  const restore = useRestoreProject(userId, projectId);
  const edit = useEditProject(userId, projectId);
  const [zipBusy, setZipBusy] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);
  const [tabChoice, setTabChoice] = useState<Tab>("diagram");
  const [chatOpen, setChatOpen] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const nextTurnId = useRef(1);

  const data = project.data;
  // The older format has no diagram, so it opens on Details.
  const tab: Tab = data !== undefined && data.kind === null && tabChoice === "diagram" ? "details" : tabChoice;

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

  const chooseTab = (next: Tab) => {
    setChatOpen(false);
    setTabChoice(next);
  };

  const send = (instruction: string) => {
    if (data === undefined || data.revision === null || edit.isPending) return;
    const id = nextTurnId.current;
    nextTurnId.current += 1;
    const before = data.blueprint;
    const fromRevision = data.revision;
    setTurns((current) => [...current, { id, instruction, status: "pending" }]);
    setChatOpen(true);
    edit.mutate(
      { instruction, baseRevision: fromRevision },
      {
        onSuccess: (result) =>
          setTurns((current) =>
            current.map((turn) =>
              turn.id === id
                ? {
                    ...turn,
                    status: "done",
                    summary: result.summary,
                    changed: result.changed,
                    lines: result.changed ? diffBlueprints(before, result.blueprint) : [],
                    fromRevision,
                    revision: result.revision,
                    credits: result.creditsCharged,
                  }
                : turn,
            ),
          ),
        onError: (error) =>
          setTurns((current) =>
            current.map((turn) =>
              turn.id === id
                ? { ...turn, status: "error", error: describeApiError(error), needsUpgrade: error instanceof ApiError && error.code === "upgrade_required" }
                : turn,
            ),
          ),
      },
    );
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
          : null;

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
        {data !== undefined && (
          <Button variant="outline" size="sm" onClick={() => void downloadZip()} disabled={zipBusy} aria-label="Download project as ZIP">
            {zipBusy ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <Download aria-hidden="true" className="size-4" />}
            Export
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
          <div role="tablist" className="flex gap-5 overflow-x-auto border-b">
            <TabButton label="Diagram" active={!chatOpen && tab === "diagram"} disabled={data.kind === null} onClick={() => chooseTab("diagram")} />
            <TabButton label="Details" active={!chatOpen && tab === "details"} onClick={() => chooseTab("details")} />
            <TabButton label="History" active={!chatOpen && tab === "history"} onClick={() => chooseTab("history")} />
            <TabButton label="Check" active={!chatOpen && tab === "check"} onClick={() => chooseTab("check")} />
          </div>

          {chatOpen ? (
            <EditChat turns={turns} />
          ) : tab === "diagram" ? (
            <DiagramView blueprint={data.blueprint} kind={data.kind} />
          ) : tab === "details" ? (
            <BlueprintCard project={data} />
          ) : tab === "history" ? (
            <HistoryPanel userId={userId} projectId={projectId} />
          ) : (
            <CheckPanel blueprint={data.blueprint} kind={data.kind} />
          )}
        </>
      )}

      <EditBar onSend={send} busy={edit.isPending} disabledReason={editBlockedReason} />
    </div>
  );
}
