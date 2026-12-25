"use client";

import { Check, ChevronDown, Cpu } from "lucide-react";
import { Dialog } from "radix-ui";
import { useState } from "react";
import type { ModelDefinition } from "@/lib/api/models";
import { APP_LINKS } from "@/lib/app-links";
import { cn } from "@/lib/utils";

/** One line under each model name. A model missing here just shows no line. */
const DESCRIPTIONS: Record<string, string> = {
  "claude-fable-5.2": "For your toughest projects. Uses the most credits",
  "claude-opus-5.6": "For complex, detailed builds",
  "claude-sonnet-5.6": "Good quality, fewer credits",
  "claude-haiku-5.5": "Fastest, lowest credit use",
};

/**
 * The model chooser, ported from mobile-app/components/ModelPicker.tsx: a small pill that shows the
 * chosen model and opens a bottom sheet with every model. Models marked "coming soon" cannot be
 * picked. Until the person picks one, the recommended model is shown (it is also the server's default).
 */
export function ModelPicker({
  models,
  selectedModelId,
  onSelect,
  disabled = false,
  compact = false,
}: {
  models: readonly ModelDefinition[];
  selectedModelId: string | null;
  onSelect: (model: ModelDefinition) => void;
  disabled?: boolean;
  /** The small version that sits inside the prompt box, bottom left. */
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = models.find((model) => model.id === selectedModelId) ?? models.find((model) => model.recommended);

  // Only the free plan is sent locked models.
  const locked = models.some((model) => model.requiredPlan !== undefined);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={`Model: ${selected?.label ?? "Choose a model"}`}
          className={cn(
            "inline-flex items-center whitespace-nowrap rounded-full border bg-card font-semibold outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
            compact ? "h-8 max-w-[11rem] min-w-0 gap-1.5 px-2.5 text-xs" : "h-10 w-fit gap-2 px-3.5 text-[13px]",
          )}
        >
          <Cpu aria-hidden="true" className="size-[15px] shrink-0 text-brand" />
          <span className="truncate">{selected?.label ?? "Choose a model"}</span>
          <ChevronDown aria-hidden="true" className="ml-auto size-[15px] shrink-0 text-muted-foreground" />
        </button>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto w-full max-w-[480px] rounded-t-[22px] border bg-card p-[18px] pb-6 outline-none data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom"
        >
          <Dialog.Title className="mb-3 text-[17px] font-bold">Choose a model</Dialog.Title>

          <ul className="flex flex-col gap-2">
            {models.map((model) => {
              const comingSoon = model.status === "coming_soon";
              const isSelected = model.id === selected?.id;
              return (
                <li key={model.id}>
                  <button
                    type="button"
                    disabled={comingSoon}
                    aria-pressed={isSelected}
                    onClick={() => {
                      if (model.requiredPlan !== undefined) {
                        window.location.assign(APP_LINKS.plans);
                        return;
                      }
                      onSelect(model);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border px-3.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      comingSoon ? "opacity-50" : "hover:bg-accent",
                      model.requiredPlan !== undefined && "text-muted-foreground",
                      isSelected && "border-brand",
                    )}
                  >
                    <span className="flex min-w-0 flex-col gap-0.5 py-2">
                      <span className="text-[15px] font-bold">{model.label}</span>
                      <span className="text-xs text-muted-foreground">{DESCRIPTIONS[model.id]}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {model.costLevel !== undefined && (
                        <span className="text-xs font-semibold text-muted-foreground" title="More $ uses more credits">
                          {"$".repeat(model.costLevel)}
                        </span>
                      )}
                      {model.requiredPlan !== undefined ? (
                        <span className="rounded-lg border border-brand px-2 py-1 text-[9.5px] font-bold tracking-wider text-brand uppercase">
                          {model.requiredPlan}
                        </span>
                      ) : model.recommended && locked ? (
                        <span className="rounded-lg border px-2 py-1 text-[9.5px] font-bold tracking-wider uppercase">
                          Free · Blueprint only
                        </span>
                      ) : model.recommended ? (
                        <span className="rounded-lg bg-primary px-2 py-1 text-[9.5px] font-bold tracking-wider text-primary-foreground">
                          RECOMMENDED
                        </span>
                      ) : comingSoon ? (
                        <span className="rounded-lg border px-2 py-1 text-[9.5px] font-bold tracking-wider text-muted-foreground">
                          COMING SOON
                        </span>
                      ) : null}
                      {isSelected && <Check aria-hidden="true" className="size-4 text-brand" />}
                    </span>
                  </button>
                </li>
              );
            })}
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
