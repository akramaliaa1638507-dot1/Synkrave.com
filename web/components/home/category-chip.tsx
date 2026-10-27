"use client";

import { ChevronDown } from "lucide-react";
import { TemplateIcon } from "@/components/home/template-icon";
import type { BlueprintKind, TemplateCategory } from "@/lib/api/templates";
import { CATEGORY_COPY } from "@/lib/category-copy";

/**
 * The pill above the prompt box that shows what is being built (Website, Automation or AI Agent).
 * Tapping it opens the category sheet, so the person can switch without picking a template.
 */
export function CategoryChip({
  category,
  onClick,
  disabled = false,
}: {
  category: TemplateCategory | undefined;
  onClick: () => void;
  disabled?: boolean;
}) {
  const id: BlueprintKind = category?.id ?? "website";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={`Category: ${CATEGORY_COPY[id].tab}`}
      className="inline-flex h-10 w-fit shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-primary px-3.5 text-[13px] font-semibold text-primary-foreground outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
    >
      <TemplateIcon name={category?.icon ?? "globe"} className="size-[15px] shrink-0" />
      <span>{CATEGORY_COPY[id].tab}</span>
      <ChevronDown aria-hidden="true" className="size-[15px] shrink-0" />
    </button>
  );
}
