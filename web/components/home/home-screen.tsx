"use client";

import { ChevronRight, CircleAlert, LayoutGrid, LoaderCircle, RefreshCw } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { CategoryPicker } from "@/components/home/category-picker";
import { GenerationPanel } from "@/components/home/generation-panel";
import { ModelPicker } from "@/components/home/model-picker";
import { PromptCard } from "@/components/home/prompt-card";
import { TemplateSheet } from "@/components/home/template-sheet";
import { Button } from "@/components/ui/button";
import { useGeneration } from "@/hooks/use-generation";
import { useGreeting } from "@/hooks/use-greeting";
import { useKeyboardHeight } from "@/hooks/use-keyboard-height";
import { useModels } from "@/hooks/use-models";
import { useTemplates } from "@/hooks/use-templates";
import type { AuthUser } from "@/lib/api/types";
import type { BlueprintKind, Template } from "@/lib/api/templates";
import { APP_LINKS } from "@/lib/app-links";
import { CATEGORY_COPY } from "@/lib/category-copy";

/**
 * The signed-in home screen. On a phone it fits on one screen and does not scroll. From top to
 * bottom: the free space (the logo and a greeting while the box is empty), the prompt box, the
 * Generate button and a quiet "Start from a template" line. The bottom tabs are drawn by the shell.
 * The box is small and grows with the text (components/home/prompt-card.tsx) and the model chip
 * sits inside it. While the on-screen keyboard is open the template line is hidden (and the shell
 * hides the tabs). The template line first asks what is being built (components/home/category-picker.tsx:
 * Website, Automation, AI Agent), then opens that category's template list and example prompts in a
 * bottom sheet (components/home/template-sheet.tsx). Credits show as one chip in the header.
 *
 * There is no category pill any more. A typed prompt is a Website until the automatic detection
 * step is built; a template always sets its own category.
 *
 * Nothing here syncs state in an effect. What is selected is worked out while rendering from the
 * catalog plus two small choices (the category and the template the person tapped).
 */
export function HomeScreen({ user }: { user: AuthUser }) {
  const templates = useTemplates(user.id);
  const generation = useGeneration();
  const models = useModels();
  const greeting = useGreeting(user.displayName);
  const keyboardHeight = useKeyboardHeight();
  const [modelChoice, setModelChoice] = useState<string | null>(null);
  const modelList = models.data?.models ?? [];
  const busy = generation.isBusy;
  const [categoryChoice, setCategoryChoice] = useState<BlueprintKind>("website");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [hint, setHint] = useState<string | null>(null);

  const catalog = templates.data;
  const categories = catalog?.categories ?? [];
  const firstCategory = categories[0];
  const category: BlueprintKind | null =
    firstCategory === undefined
      ? null
      : categories.some((item) => item.id === categoryChoice)
        ? categoryChoice
        : firstCategory.id;

  const inView: readonly Template[] =
    catalog === undefined
      ? []
      : category === null
        ? catalog.templates
        : catalog.templates.filter((template) => template.category === category);

  // Each category has one describe-your-own template. Finding it by promptMode, not by id, keeps
  // this working for custom, custom-automation and custom-agent.
  const freeform = inView.find((template) => template.promptMode === "freeform") ?? null;
  const selected = inView.find((template) => template.id === selectedId) ?? freeform;
  // Whether this tier can use the free-text prompt, from the server's own flag on the freeform template.
  const canUseFreeform = freeform !== null && !freeform.locked;

  const copy = CATEGORY_COPY[category ?? "website"];
  // The model chip is always shown once the list has loaded, so the person sees which model runs,
  // even while only one model is active. Coming-soon models stay locked in the sheet.
  const hasModels = modelList.length > 0;

  const changeCategory = (next: BlueprintKind) => {
    setCategoryChoice(next);
    setSelectedId(null);
  };

  // Tapping the selected card again goes back to the free-text box of the category.
  const selectTemplate = (template: Template) => {
    if (busy) return;
    setSelectedId(selected?.id === template.id ? null : template.id);
  };

  const changePrompt = (value: string) => {
    setPrompt(value);
    setHint(null);
  };

  // Generate stays tappable. An empty prompt gets a short message instead of a greyed-out button.
  const submit = () => {
    if (selected === null || busy) return;
    if (selected.promptMode === "freeform") {
      if (!canUseFreeform) {
        openPlans();
        return;
      }
      if (prompt.trim() === "") {
        setHint("Describe what you want to build first.");
        return;
      }
    }
    setHint(null);
    void generation.start({
      templateId: selected.id,
      prompt: selected.promptMode === "freeform" ? prompt.trim() : undefined,
      kind: category,
      model: modelChoice ?? undefined,
    });
  };

  const pickExample = (example: string) => {
    setSelectedId(null);
    changePrompt(example);
    setSheetOpen(false);
  };

  const openPlans = () => {
    window.open(APP_LINKS.plans, "_blank", "noopener,noreferrer");
  };

  const modelSlot = hasModels ? (
    <ModelPicker
      compact
      models={modelList}
      selectedModelId={modelChoice}
      onSelect={(model) => setModelChoice(model.id)}
      disabled={busy}
    />
  ) : null;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 md:mx-auto md:h-auto md:max-w-2xl md:gap-4">
      <h1 className="hidden text-3xl font-semibold tracking-tight md:block">
        Turn ideas <span className="text-brand">into blueprints.</span>
      </h1>

      {catalog === undefined && templates.isPending && (
        <div className="flex items-center gap-3 rounded-xl border bg-card p-4 text-sm text-muted-foreground" aria-busy="true">
          <LoaderCircle aria-hidden="true" className="size-5 animate-spin text-brand" />
          Loading your templates
        </div>
      )}

      {catalog === undefined && templates.isError && (
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
          <div className="flex items-start gap-3 text-sm">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-destructive" />
            <p>Couldn&apos;t load your templates.</p>
          </div>
          <Button variant="outline" onClick={() => void templates.refetch()} disabled={templates.isFetching}>
            <RefreshCw aria-hidden="true" className="size-4" />
            Try again
          </Button>
        </div>
      )}

      {catalog !== undefined && (
        <>
          {/* The free space above the box. It is only here on a phone. It keeps the box at the bottom
              even when the logo is gone (as soon as something is typed). */}
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-hidden text-center md:hidden">
            {prompt === "" && (
              <>
                <Image src="/logo-mark.png" alt="" width={72} height={65} priority className="opacity-90" />
                {greeting !== null && <p className="text-xl font-semibold tracking-tight">{greeting}</p>}
                <p className="text-sm text-muted-foreground">Describe an idea and get a blueprint.</p>
              </>
            )}
          </div>

          <PromptCard
            copy={copy}
            template={selected}
            prompt={prompt}
            onChangePrompt={changePrompt}
            canUseFreeform={canUseFreeform}
            onChangeTemplate={() => {
              if (!busy) setSelectedId(null);
            }}
            modelSlot={modelSlot}
            isGenerating={busy}
          />

          <GenerationPanel
            state={generation.state}
            onDismiss={generation.reset}
            onRetrySave={() => void generation.retrySave()}
          />

          {hint !== null && (
            <p role="status" className="shrink-0 text-center text-sm text-muted-foreground">
              {hint}
            </p>
          )}

          <Button
            size="lg"
            disabled={selected === null || busy}
            onClick={submit}
            aria-busy={busy}
            className="h-12 w-full shrink-0 rounded-xl text-base"
          >
            {busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
            Generate Blueprint
          </Button>

          {keyboardHeight === 0 && (
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              disabled={busy}
              className="flex h-9 w-full shrink-0 items-center justify-center gap-2 rounded-lg text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              <LayoutGrid aria-hidden="true" className="size-4" />
              Start from a template
              <ChevronRight aria-hidden="true" className="size-4" />
            </button>
          )}

          <CategoryPicker
            open={pickerOpen}
            onOpenChange={setPickerOpen}
            categories={categories}
            onChange={(next) => {
              changeCategory(next);
              setPickerOpen(false);
              setSheetOpen(true);
            }}
          />

          <TemplateSheet
            open={sheetOpen}
            onOpenChange={setSheetOpen}
            domains={catalog.domains}
            templates={inView}
            selectedTemplateId={selected?.id ?? null}
            onSelectTemplate={(template) => {
              selectTemplate(template);
              setSheetOpen(false);
            }}
            onLockedTemplatePress={openPlans}
            examples={canUseFreeform ? copy.examples : []}
            onPickExample={pickExample}
          />
        </>
      )}
    </div>
  );
}
