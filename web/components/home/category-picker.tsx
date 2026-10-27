"use client";

import { Check, Smartphone } from "lucide-react";
import { Dialog } from "radix-ui";
import { TemplateIcon } from "@/components/home/template-icon";
import type { BlueprintKind, TemplateCategory } from "@/lib/api/templates";
import { CATEGORY_COPY } from "@/lib/category-copy";
import { cn } from "@/lib/utils";

/**
 * Step one of "Start from a template": what are you building? A bottom sheet that lists the
 * categories (the list comes from the server). Choosing one reports it, and the home screen then
 * opens the template list of that category. App is shown as coming soon and cannot be chosen.
 */
export function CategoryPicker({
  open,
  onOpenChange,
  categories,
  active,
  onChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: readonly TemplateCategory[];
  active: BlueprintKind | null;
  onChange: (category: BlueprintKind) => void;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto w-full max-w-[480px] rounded-t-[22px] border bg-card p-[18px] pb-6 outline-none data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom"
        >
          <Dialog.Title className="mb-3 text-[17px] font-bold">What are you building?</Dialog.Title>

          <ul className="flex flex-col gap-2">
            {categories.map((category) => {
              const isSelected = category.id === active;
              return (
                <li key={category.id}>
                  <button
                    type="button"
                    onClick={() => onChange(category.id)}
                    className={cn(
                      "flex min-h-16 w-full items-center gap-3 rounded-xl border px-3.5 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
                      isSelected && "border-primary",
                    )}
                  >
                    <TemplateIcon name={category.icon} className="size-[22px] shrink-0" />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-[15px] font-bold">{CATEGORY_COPY[category.id].tab}</span>
                      <span className="line-clamp-2 text-xs text-muted-foreground">{category.summary}</span>
                    </span>
                    {isSelected && <Check aria-hidden="true" className="size-4 shrink-0 text-brand" />}
                  </button>
                </li>
              );
            })}
            <li>
              <div
                aria-disabled="true"
                className="flex min-h-16 w-full items-center gap-3 rounded-xl border px-3.5 text-left opacity-50"
              >
                <Smartphone aria-hidden="true" className="size-[22px] shrink-0" />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[15px] font-bold">App</span>
                  <span className="text-xs text-muted-foreground">Mobile app on React Native</span>
                </span>
                <span className="rounded-lg border px-2 py-1 text-[9.5px] font-bold tracking-wider text-muted-foreground">SOON</span>
              </div>
            </li>
          </ul>

          <Dialog.Close asChild>
            <button
              type="button"
              className="mt-2 h-11 w-full rounded-md text-sm font-semibold text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Close
            </button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
