"use client";

import { Archive, ArrowLeft, LoaderCircle, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useBuilds, useModeA } from "@/hooks/use-build";
import { useProjects, useSetProjectStatus } from "@/hooks/use-projects";
import type { BuildSummary } from "@/lib/api/build";
import { describeApiError } from "@/lib/api/describe-error";
import type { ProjectStatus, ProjectSummary } from "@/lib/api/projects";
import { cn } from "@/lib/utils";

/**
 * The person's saved projects, ported from mobile-app/app/projects.tsx. Active and Archived are two
 * tabs. Archiving hides a project from the Active tab and blocks edits until it is restored.
 * A row opens the project screen (app/project/[id]).
 */
const KIND_LABEL: Record<string, string> = {
  website: "Website",
  automation: "Automation",
  agent: "AI Agent",
  app: "App",
  website_app: "Website + App",
  web_platform: "Web Platform",
};

function whenText(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function metaText(project: ProjectSummary): string {
  const kind = project.kind === null ? "Older format (not editable)" : (KIND_LABEL[project.kind] ?? project.kind);
  const revision = project.revision === null ? "" : ` · v${project.revision}`;
  const when = whenText(project.updatedAt);
  return `${kind}${revision}${when === "" ? "" : ` · ${when}`}`;
}

export function ProjectsScreen({ userId }: { userId: string }) {
  const [filter, setFilter] = useState<ProjectStatus>("active");
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const projects = useProjects(userId, filter);
  // Mode A testers also see their builds in the Active tab. For everyone else both stay empty and nothing changes.
  const modeA = useModeA(userId);
  const builds = useBuilds(userId, modeA.available && filter === "active");
  const buildList = filter === "active" ? (builds.data ?? []) : [];
  const setStatus = useSetProjectStatus(userId);
  const busyId = setStatus.isPending ? (setStatus.variables?.id ?? null) : null;

  const changeFilter = (next: ProjectStatus) => {
    setFilter(next);
    setNotice(null);
  };

  const toggleArchive = (project: ProjectSummary) => {
    if (busyId !== null) return;
    const next: ProjectStatus = project.status === "active" ? "archived" : "active";
    setNotice(null);
    setStatus.mutate(
      { id: project.id, status: next },
      {
        onSuccess: () => setNotice({ tone: "ok", text: next === "archived" ? "Project archived" : "Project restored" }),
        onError: (error) => setNotice({ tone: "error", text: `Couldn't update the project. ${describeApiError(error)}` }),
      },
    );
  };

  return (
    <div className="flex flex-col gap-4 pb-8">
      <div className="flex items-center gap-3">
        <Link
          href="/"
          aria-label="Back to home"
          className="flex size-10 items-center justify-center rounded-md outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft aria-hidden="true" className="size-[22px]" />
        </Link>
        <h1 className="text-[22px] font-bold tracking-tight">My projects</h1>
      </div>

      <div role="tablist" className="flex gap-2">
        <FilterTab label="Active" selected={filter === "active"} onPress={() => changeFilter("active")} />
        <FilterTab label="Archived" selected={filter === "archived"} onPress={() => changeFilter("archived")} />
      </div>

      {notice !== null && (
        <p role="status" className={cn("text-sm", notice.tone === "ok" ? "text-muted-foreground" : "text-destructive")}>
          {notice.text}
        </p>
      )}

      {projects.isPending && (
        <div className="flex justify-center py-6" aria-busy="true">
          <LoaderCircle aria-hidden="true" className="size-6 animate-spin text-brand" />
        </div>
      )}

      {projects.isError && (
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
          <p className="text-sm text-destructive">{describeApiError(projects.error)}</p>
          <Button onClick={() => void projects.refetch()} disabled={projects.isFetching}>
            Try again
          </Button>
        </div>
      )}

      {projects.data !== undefined && projects.data.length === 0 && buildList.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {filter === "active" ? "No projects yet. Generate a blueprint and it shows up here." : "Nothing archived."}
        </p>
      )}

      {projects.data !== undefined && projects.data.length > 0 && (
        <ul className="flex flex-col gap-3">
          {projects.data.map((project) => (
            <ProjectRow
              key={project.id}
              project={project}
              busy={busyId === project.id}
              disabled={busyId !== null}
              onToggleArchive={() => toggleArchive(project)}
            />
          ))}
        </ul>
      )}

      {buildList.length > 0 && (
        <>
          <h2 className="pt-2 text-sm font-semibold text-muted-foreground">Builds</h2>
          <ul className="flex flex-col gap-3">
            {buildList.map((build) => (
              <BuildRow key={build.id} build={build} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

const BUILD_TARGET_LABEL: Record<string, string> = { web: "Website", expo: "Mobile app", agent: "AI Agent", automation: "Automation" };
const BUILD_STATUS_LABEL: Record<string, string> = {
  pending: "Starting",
  running: "Building",
  completed: "Ready",
  failed: "Didn't finish",
};

function BuildRow({ build }: { build: BuildSummary }) {
  const when = whenText(build.createdAt);
  const target = BUILD_TARGET_LABEL[build.target] ?? build.target;
  const status = BUILD_STATUS_LABEL[build.status] ?? build.status;
  return (
    <li className="flex items-center gap-3 rounded-xl border bg-card p-4">
      <Link
        href={`/build/${encodeURIComponent(build.id)}`}
        aria-label={`Open ${build.name}`}
        className="flex min-w-0 flex-1 flex-col gap-1 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="truncate text-base font-semibold">{build.name}</span>
        <span className="text-[13px] text-muted-foreground">{`${target} · ${status}${when === "" ? "" : ` · ${when}`}`}</span>
      </Link>
      {(build.status === "pending" || build.status === "running") && (
        <LoaderCircle aria-hidden="true" className="size-[18px] shrink-0 animate-spin text-brand" />
      )}
    </li>
  );
}

function FilterTab({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onPress}
      className={cn(
        "h-10 rounded-lg border px-4 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring",
        selected ? "bg-accent text-accent-foreground" : "bg-transparent text-muted-foreground hover:bg-accent",
      )}
    >
      {label}
    </button>
  );
}

function ProjectRow({
  project,
  busy,
  disabled,
  onToggleArchive,
}: {
  project: ProjectSummary;
  busy: boolean;
  disabled: boolean;
  onToggleArchive: () => void;
}) {
  const active = project.status === "active";
  return (
    <li className="flex items-center gap-3 rounded-xl border bg-card p-4">
      <Link
        href={`/project/${encodeURIComponent(project.id)}`}
        aria-label={`Open ${project.name}`}
        className="flex min-w-0 flex-1 flex-col gap-1 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="truncate text-base font-semibold">{project.name}</span>
        <span className="text-[13px] text-muted-foreground">{metaText(project)}</span>
      </Link>
      <button
        type="button"
        aria-label={active ? `Archive ${project.name}` : `Restore ${project.name}`}
        disabled={disabled}
        onClick={onToggleArchive}
        className="flex size-10 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
      >
        {busy ? (
          <LoaderCircle aria-hidden="true" className="size-[18px] animate-spin" />
        ) : active ? (
          <Archive aria-hidden="true" className="size-[18px]" />
        ) : (
          <RotateCcw aria-hidden="true" className="size-[18px]" />
        )}
      </button>
    </li>
  );
}
