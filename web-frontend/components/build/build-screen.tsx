"use client";

import { ArrowLeft, Download, FileText, GitBranch, LoaderCircle, Rocket } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { DeployError } from "@/components/build/deploy-error";
import { GitSheet } from "@/components/project/git-sheet";
import { VercelSheet } from "@/components/project/vercel-sheet";
import { TAB_PANEL_ID, TabBar, tabDomId, type TabItem } from "@/components/project/project-tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useBuild, useBuildFile, useBuildName, useFixActions, useFixes } from "@/hooks/use-build";
import { useGitPush } from "@/hooks/use-git-push";
import { useVercelPreview } from "@/hooks/use-vercel-preview";
import { fetchBuildZip, type BuildJob } from "@/lib/api/build";
import { describeApiError } from "@/lib/api/describe-error";
import { saveBlob } from "@/lib/api/project-detail";
import { slugify } from "@/lib/blueprint-view";

type Tab = "files" | "changes";

const TABS: TabItem<Tab>[] = [
  { id: "files", label: "Files" },
  { id: "changes", label: "Changes" },
];

export function BuildScreen({ userId, jobId }: { userId: string; jobId: string }) {
  const build = useBuild(userId, jobId);
  const job = build.data;
  const name = useBuildName(job?.specId).data?.appName ?? "Build";
  const done = job?.status === "completed";

  const [tab, setTab] = useState<Tab>("files");
  const [gitOpen, setGitOpen] = useState(false);
  const git = useGitPush(userId, jobId, gitOpen, "build");
  const [vercelOpen, setVercelOpen] = useState(false);
  const vercel = useVercelPreview(userId, jobId, vercelOpen, "build");
  const [zipBusy, setZipBusy] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);

  const downloadZip = async () => {
    setZipBusy(true);
    setZipError(null);
    try {
      saveBlob(await fetchBuildZip(jobId), `${slugify(name) || "build"}.zip`);
    } catch (error) {
      setZipError(`Couldn't download the ZIP. ${describeApiError(error)}`);
    } finally {
      setZipBusy(false);
    }
  };

  const extras = [git.extras, vercel.extras].filter((item) => item !== null);
  const envVars = [...new Map(extras.flatMap((item) => item.envVars).map((v) => [v.name, v])).values()];
  const warnings = [...new Set(extras.flatMap((item) => item.warnings))];

  return (
    <div className="flex flex-col gap-4 pb-4">
      <div className="flex items-center gap-3">
        <Link
          href="/projects"
          aria-label="Back to my projects"
          className="flex size-10 shrink-0 items-center justify-center rounded-md outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft aria-hidden="true" className="size-[22px]" />
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-[22px] font-bold tracking-tight">{name}</h1>
        {done && job.target !== "expo" && (
          <Button variant="outline" size="sm" onClick={() => setVercelOpen(true)} aria-label="Deploy to Vercel">
            <Rocket aria-hidden="true" className="size-4" />
            <span className="max-sm:sr-only">Deploy</span>
          </Button>
        )}
        {done && (
          <>
            <Button variant="outline" size="sm" onClick={() => setGitOpen(true)} aria-label="Push to Git">
              <GitBranch aria-hidden="true" className="size-4" />
              <span className="max-sm:sr-only">Git</span>
            </Button>
            <Button variant="outline" size="sm" onClick={() => void downloadZip()} disabled={zipBusy} aria-label="Download as ZIP">
              {zipBusy ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <Download aria-hidden="true" className="size-4" />
              )}
              <span className="max-sm:sr-only">Export</span>
            </Button>
          </>
        )}
      </div>

      {zipError !== null && (
        <p role="status" className="text-sm text-destructive">
          {zipError}
        </p>
      )}

      {(envVars.length > 0 || warnings.length > 0) && (
        <div className="flex flex-col gap-2 rounded-xl border bg-card p-4 text-sm">
          {envVars.length > 0 && <p>Add these in your Vercel project (Settings, Environment Variables), then deploy again:</p>}
          {envVars.map((v) => (
            <p key={v.name} className="break-all">
              <code>{v.name}</code>
              {v.required ? " (needed)" : ""} <span className="text-muted-foreground">{v.note}</span>
            </p>
          ))}
          {warnings.map((warning) => (
            <p key={warning} className="text-destructive">
              {warning}
            </p>
          ))}
        </div>
      )}

      {done && vercel.failedId !== null && (
        <DeployError
          key={vercel.failedId}
          userId={userId}
          jobId={jobId}
          deploymentId={vercel.failedId}
          onFixAsked={() => setTab("changes")}
        />
      )}

      {build.isPending && (
        <div className="flex justify-center py-6" aria-busy="true">
          <LoaderCircle aria-hidden="true" className="size-6 animate-spin text-brand" />
        </div>
      )}

      {build.isError && (
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
          <p role="status" className="text-sm text-destructive">
            {describeApiError(build.error)}
          </p>
          <Button onClick={() => void build.refetch()} disabled={build.isFetching}>
            Try again
          </Button>
        </div>
      )}

      {(job?.status === "pending" || job?.status === "running") && (
        <div className="flex flex-col items-center gap-2 rounded-xl border bg-card p-4" aria-live="polite">
          <LoaderCircle aria-hidden="true" className="size-6 animate-spin text-brand" />
          <p className="text-sm">
            {job.groupsTotal > 0 ? `Building, step ${job.groupsDone} of ${job.groupsTotal}` : "Building your project"}
          </p>
          <p className="text-xs text-muted-foreground">You can leave. It keeps going.</p>
        </div>
      )}

      {job?.status === "failed" && (
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
          <p className="text-sm text-destructive">{job.error?.message ?? "This build failed."}</p>
          <Button asChild>
            <Link href="/">Start a new build</Link>
          </Button>
        </div>
      )}

      {done && (
        <>
          <TabBar tabs={TABS} active={tab} onChange={setTab} label="Build views" />
          <div id={TAB_PANEL_ID} role="tabpanel" aria-labelledby={tabDomId(tab)}>
            {tab === "files" ? <Files jobId={jobId} files={job.files} /> : <Changes userId={userId} jobId={jobId} />}
          </div>
        </>
      )}

      {done && <GitSheet open={gitOpen} onOpenChange={setGitOpen} projectName={name} git={git} />}
      {done && job.target !== "expo" && <VercelSheet open={vercelOpen} onOpenChange={setVercelOpen} vercel={vercel} />}
    </div>
  );
}

function Files({ jobId, files }: { jobId: string; files: BuildJob["files"] }) {
  const [openPath, setOpenPath] = useState<string | null>(null);
  const file = useBuildFile(jobId, openPath);

  return (
    <ul className="flex flex-col gap-2">
      {files.map((item) => {
        const open = item.path === openPath;
        return (
          <li key={item.path} className="rounded-xl border bg-card p-3">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpenPath(open ? null : item.path)}
              className="flex w-full items-center gap-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <FileText aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 break-all">{item.path}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{(item.bytes / 1024).toFixed(1)} KB</span>
            </button>
            {open &&
              (file.isError ? (
                <p className="mt-2 text-sm text-destructive">{describeApiError(file.error)}</p>
              ) : file.data === undefined ? (
                <LoaderCircle aria-label="Loading" className="mt-2 size-4 animate-spin" />
              ) : (
                <pre className="mt-2 max-h-96 overflow-auto text-xs">{file.data}</pre>
              ))}
          </li>
        );
      })}
    </ul>
  );
}

function Changes({ userId, jobId }: { userId: string; jobId: string }) {
  const fixes = useFixes(userId, jobId, true);
  const { propose, decide } = useFixActions(userId, jobId);
  const [value, setValue] = useState("");
  const list = fixes.data?.fixes ?? [];
  const waiting = list.some((fix) => fix.status === "proposed");
  // Only the most recently accepted change can be undone (the server enforces this too).
  const newestAccepted = list
    .filter((fix) => fix.status === "accepted")
    .sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? ""))[0]?.id;
  const blocked = propose.isPending || decide.isPending || waiting || fixes.data === undefined || fixes.data.fixesLeft <= 0;
  const failure = propose.error ?? decide.error ?? fixes.error;

  const send = () => {
    const instruction = value.trim();
    if (instruction === "" || blocked) return;
    propose.mutate(instruction, { onSuccess: () => setValue("") });
  };

  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <Input
          aria-label="Ask for a change"
          placeholder="Ask for a change..."
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <Button type="submit" disabled={blocked || value.trim() === ""}>
          {propose.isPending && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
          Send
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">
        {waiting ? "Accept or reject the waiting change first." : "Your files don't change until you accept."}
        {fixes.data !== undefined && ` Changes left: ${fixes.data.fixesLeft}.`}
      </p>
      {failure !== null && (
        <p role="status" className="text-sm text-destructive">
          {describeApiError(failure)}
        </p>
      )}
      {list.map((fix) => (
        <div key={fix.id} className="flex flex-col gap-2 rounded-xl border bg-card p-3 text-sm">
          <p className="font-medium">{fix.instruction}</p>
          {fix.summary !== null && <p>{fix.summary}</p>}
          {fix.note !== null && <p className="text-muted-foreground">{fix.note}</p>}
          {fix.changes.map((change) => (
            <p key={change.path} className="text-xs break-all text-muted-foreground">
              {change.action}: {change.path}
            </p>
          ))}
          {fix.error?.message != null && <p className="text-destructive">{fix.error.message}</p>}
          {fix.status === "proposed" ? (
            <div className="flex gap-2">
              <Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ fixId: fix.id, action: "accept" })}>
                Accept
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={decide.isPending}
                onClick={() => decide.mutate({ fixId: fix.id, action: "reject" })}
              >
                Reject
              </Button>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground capitalize">{fix.status}</p>
          )}
          {fix.id === newestAccepted && (
            <Button
              size="sm"
              variant="ghost"
              className="self-start"
              disabled={decide.isPending}
              onClick={() => decide.mutate({ fixId: fix.id, action: "undo" })}
            >
              Undo
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}
