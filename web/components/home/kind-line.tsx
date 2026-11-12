"use client";

import type { BlueprintKind, TemplateCategory } from "@/lib/api/templates";
import { CATEGORY_COPY } from "@/lib/category-copy";
import { cn } from "@/lib/utils";

/**
 * The line under the prompt box that says what the prompt looks like:
 *   checking   "Checking what this is..."
 *   sure       "Looks like Website . Change"     (or "Building: Website . Change" after the person chose)
 *   choose     the five kinds as buttons, with "Not sure what this is. What are you building?"
 *              when the server could not tell, or "What are you building?" after Change.
 * The kinds come from the server's category list, so a new kind shows up without a change here.
 */
export type KindLineMode = "checking" | "sure" | "choose";

export function KindLine({
  mode,
  kind,
  chosen,
  unsure,
  categories,
  onChange,
  onChoose,
}: {
  mode: KindLineMode;
  kind: BlueprintKind | null;
  /** The person picked the kind, it was not detected. */
  chosen: boolean;
  /** The server could not tell, so the question is "Not sure...". */
  unsure: boolean;
  categories: readonly TemplateCategory[];
  onChange: () => void;
  onChoose: (kind: BlueprintKind) => void;
}) {
  if (mode === "checking") {
    return (
      <p role="status" className="shrink-0 px-1 text-[13px] text-muted-foreground">
        Checking what this is...
      </p>
    );
  }

  if (mode === "choose") {
    return (
      <div className="flex shrink-0 flex-col gap-2 px-1">
        <p role="status" className="text-[13px] text-muted-foreground">
          {unsure ? "Not sure what this is. What are you building?" : "What are you building?"}
        </p>
        <div className="flex flex-wrap gap-2">
          {categories.map((category) => (
            <button
              key={category.id}
              type="button"
              aria-pressed={category.id === kind}
              onClick={() => onChoose(category.id)}
              className={cn(
                "h-9 rounded-full border px-3 text-[13px] outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
                category.id === kind ? "border-brand text-brand" : "text-foreground",
              )}
            >
              {CATEGORY_COPY[category.id].tab}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <p className="shrink-0 px-1 text-[13px] text-muted-foreground">
      {chosen ? "Building: " : "Looks like "}
      <span className="font-medium text-foreground">{kind === null ? "" : CATEGORY_COPY[kind].tab}</span>
      {" . "}
      <button
        type="button"
        onClick={onChange}
        className="text-brand outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      >
        Change
      </button>
    </p>
  );
}
