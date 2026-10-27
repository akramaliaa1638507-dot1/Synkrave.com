"use client";

import { ArrowLeft, Download, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BlueprintCard } from "@/components/project/blueprint-card";
import { StructureView } from "@/components/project/structure-view";
import { Button } from "@/components/ui/button";
import { useProject, useRestoreProject } from "@/hooks/use-project";
import { ApiError, isTransient } from "@/lib/api/client";
import { describeApiError } from "@/lib/api/describe-error";
import { fetchProjectZip, saveBlob } from "@/lib/api/project-detail";
import { slugify } from "@/lib/blueprint-view";
import { cn } from "@/lib/utils";

/**
 * One saved project, ported in part from frontend/app/project/[id].tsx.
 *
 * Built here: back arrow, project name with its version, Export (ZIP download), the archived notice
 * with Restore, and two tabs: Structure (cards per kind, components/project/structure-view.tsx) and
 * Details (the schema check and the JSON, components/project/blueprint-card.tsx).
 * NOT built yet: the edit-by-chat panel and Check and fix (they charge credits), Preview on Vercel,
 * and the Git push sheet.
 */
export function ProjectScreen({ userId, projectId }: { userId: string; projectId: string }) {
  const project = useProject(userId, projectId);
  const restore = useRestoreProject(userId, projectId);
  const [zipBusy, setZipBusy] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);
  const [tabChoice, setTabChoice] = useState<"structure" | "details">("structure");

  const data = project.data;
  // The older format has no structure view, so it opens on Details.
  const tab = data !== undefined && data.kind === null ? "details" : tabChoice;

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

  const notFound = project.error instanceof ApiError && project.error.status === 404;

  return (
    <div className="flex flex-col gap-4 pb-8">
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
            {zipBusy ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <Download aria-hidden="true" className="size-4" />
            )}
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

      {data !== undefined && data.status === "archived" && (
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
          <div role="tablist" className="flex gap-5 border-b">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "structure"}
              disabled={data.kind === null}
              onClick={() => setTabChoice("structure")}
              className={cn(
                "-mb-px border-b-2 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40",
                tab === "structure" ? "border-foreground font-medium" : "border-transparent text-muted-foreground",
              )}
            >
              Structure
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "details"}
              onClick={() => setTabChoice("details")}
              className={cn(
                "-mb-px border-b-2 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
                tab === "details" ? "border-foreground font-medium" : "border-transparent text-muted-foreground",
              )}
            >
              Details
            </button>
          </div>
          {tab === "structure" ? <StructureView blueprint={data.blueprint} kind={data.kind} /> : <BlueprintCard project={data} />}
        </>
      )}
    </div>
  );
}
