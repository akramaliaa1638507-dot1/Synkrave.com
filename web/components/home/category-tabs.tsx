"use client";

import { TemplateIcon } from "@/components/home/template-icon";
import type { BlueprintKind, TemplateCategory } from "@/lib/api/templates";
import { CATEGORY_COPY } from "@/lib/category-copy";
import { cn } from "@/lib/utils";

/**
 * The three-way switch between Website, Automation and AI Agent. The categories come from the
 * server. This only draws them and reports the tap.
 */
export function CategoryTabs({
  categories,
  active,
  onChange,
  disabled = false,
}: {
  categories: readonly TemplateCategory[];
  active: BlueprintKind | null;
  onChange: (category: BlueprintKind) => void;
  disabled?: boolean;
}) {
  return (
    <div role="tablist" className="flex gap-2">
      {categories.map((category) => {
        const selected = category.id === active;
        return (
          <button
            key={category.id}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-label={category.label}
            disabled={disabled}
            onClick={() => onChange(category.id)}
            className={cn(
              "flex h-[72px] flex-1 flex-col items-center justify-center gap-1.5 rounded-xl border px-1.5 text-[13px] font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
              selected
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-card text-foreground hover:bg-accent",
            )}
          >
            <TemplateIcon
              name={category.icon}
              className={cn("size-[18px]", selected ? "text-primary-foreground" : "text-muted-foreground")}
            />
            <span className="max-w-full truncate">{CATEGORY_COPY[category.id].tab}</span>
          </button>
        );
      })}
    </div>
  );
}
