"use client";

import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import { TemplateCatalog } from "@/components/home/template-catalog";
import type { Template, TemplateDomain } from "@/lib/api/templates";

/**
 * The template list as a bottom sheet over the home screen, so the home screen itself never has
 * to scroll. The sheet scrolls inside itself. At the top: example prompts (only when the plan can
 * write its own prompt), then the same template catalog as before.
 */
export function TemplateSheet({
  open,
  onOpenChange,
  domains,
  templates,
  selectedTemplateId,
  onSelectTemplate,
  onLockedTemplatePress,
  examples,
  onPickExample,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  domains: readonly TemplateDomain[];
  templates: readonly Template[];
  selectedTemplateId: string | null;
  onSelectTemplate: (template: Template) => void;
  onLockedTemplatePress: (template: Template) => void;
  examples: readonly string[];
  onPickExample: (example: string) => void;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[88dvh] w-full max-w-[480px] flex-col rounded-t-[22px] border md:top-[8dvh] md:bottom-auto md:max-h-[84dvh] md:max-w-2xl md:rounded-[22px] bg-background outline-none data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom"
        >
          <Dialog.Title className="sr-only">Choose a template</Dialog.Title>
          <div className="flex shrink-0 items-center justify-between px-4 pt-3 pb-1">
            <span aria-hidden="true" className="w-10" />
            <span aria-hidden="true" className="h-1 w-9 rounded-full bg-border" />
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close"
                className="flex size-10 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X aria-hidden="true" className="size-5" />
              </button>
            </Dialog.Close>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            {examples.length > 0 && (
              <div className="mb-6">
                <p className="mb-2 text-xs font-semibold tracking-widest text-brand">TRY AN EXAMPLE</p>
                <div className="flex flex-wrap gap-2">
                  {examples.map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => onPickExample(example)}
                      className="rounded-full border bg-card px-3 py-2 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {example}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <TemplateCatalog
              domains={domains}
              templates={templates}
              selectedTemplateId={selectedTemplateId}
              onSelectTemplate={onSelectTemplate}
              onLockedTemplatePress={onLockedTemplatePress}
            />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
