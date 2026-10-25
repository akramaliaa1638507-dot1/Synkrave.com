"use client";

import { Copy, Download } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { saveBlob, type ProjectDetail } from "@/lib/api/project-detail";
import { blueprintStats, KIND_LABEL, slugify } from "@/lib/blueprint-view";

/**
 * The read-only blueprint view, ported in part from frontend/components/outputWorkspace.tsx:
 * name, counts, the blueprint as JSON, Download JSON and Copy. NOT ported yet: the on-device
 * schema check, and the GitHub and Bitbucket buttons.
 */
const MAX_DISPLAY_CHARS = 20_000;

function appNameOf(project: ProjectDetail): string {
  const doc = project.blueprint;
  if (typeof doc === "object" && doc !== null && "app_name" in doc) {
    const name = (doc as { app_name: unknown }).app_name;
    if (typeof name === "string" && name.trim() !== "") return name.trim();
  }
  return project.name;
}

export function BlueprintCard({ project }: { project: ProjectDetail }) {
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const stats = useMemo(() => blueprintStats(project.blueprint, project.kind), [project.blueprint, project.kind]);
  const json = useMemo(() => JSON.stringify(project.blueprint, null, 2) ?? "", [project.blueprint]);
  const truncated = json.length > MAX_DISPLAY_CHARS;
  const shown = truncated ? json.slice(0, MAX_DISPLAY_CHARS) : json;
  const kindLabel = project.kind === null ? "Older format (not editable)" : (KIND_LABEL[project.kind] ?? project.kind);
  const revision = project.revision === null ? "" : ` · v${project.revision}`;

  const download = () => {
    saveBlob(new Blob([`${json}\n`], { type: "application/json;charset=utf-8" }), `${slugify(appNameOf(project))}-blueprint.json`);
    setNotice({ tone: "ok", text: "Blueprint downloaded as a JSON file." });
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${json}\n`);
      setNotice({ tone: "ok", text: "Copied. The blueprint JSON is on your clipboard." });
    } catch {
      setNotice({ tone: "error", text: "Couldn't copy. Use Download JSON instead." });
    }
  };

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          {kindLabel}
          {revision}
        </p>
        <h2 className="text-lg font-bold tracking-tight break-words">{appNameOf(project)}</h2>
        {stats.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {stats.map((stat) => (
              <li key={stat.label} className="flex min-w-[72px] flex-col items-center rounded-lg border bg-background px-3 py-2">
                <span className="text-base font-bold">{stat.value}</span>
                <span className="text-xs text-muted-foreground">{stat.label}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-2 rounded-xl border bg-card p-4">
        <div className="flex items-center justify-between text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          <span>blueprint.json</span>
          <span>{json.length.toLocaleString()} chars</span>
        </div>
        <pre className="max-h-96 overflow-auto rounded-md bg-background p-3 font-mono text-xs leading-relaxed">{shown}</pre>
        {truncated && (
          <p className="text-xs text-muted-foreground">
            Showing the first {MAX_DISPLAY_CHARS.toLocaleString()} characters. Download for the full file.
          </p>
        )}
      </div>

      <div className="flex gap-2">
        <Button onClick={download} size="lg" className="h-11 flex-1">
          <Download aria-hidden="true" className="size-4" />
          Download JSON
        </Button>
        <Button onClick={() => void copy()} variant="outline" size="lg" className="h-11 flex-1">
          <Copy aria-hidden="true" className="size-4" />
          Copy
        </Button>
      </div>

      {notice !== null && (
        <p role="status" className={notice.tone === "ok" ? "text-sm text-muted-foreground" : "text-sm text-destructive"}>
          {notice.text}
        </p>
      )}
    </section>
  );
}
