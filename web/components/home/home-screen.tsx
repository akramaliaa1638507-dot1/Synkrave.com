"use client";

import { CircleAlert, LoaderCircle, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { CategoryTabs } from "@/components/home/category-tabs";
import { ComingSoonBanner } from "@/components/home/coming-soon-banner";
import { GenerationPanel } from "@/components/home/generation-panel";
import { LowCreditsBanner } from "@/components/home/low-credits-banner";
import { ModelPicker } from "@/components/home/model-picker";
import { PromptCard } from "@/components/home/prompt-card";
import { TemplateCatalog } from "@/components/home/template-catalog";
import { Button } from "@/components/ui/button";
import { useGeneration } from "@/hooks/use-generation";
import { useModels } from "@/hooks/use-models";
import { useTemplates } from "@/hooks/use-templates";
import type { AuthUser } from "@/lib/api/types";
import type { BlueprintKind, Template } from "@/lib/api/templates";
import { APP_LINKS } from "@/lib/app-links";
import { CATEGORY_COPY } from "@/lib/category-copy";

/**
 * The signed-in home screen, ported from frontend/app/index.tsx step by step. It has the heading,
 * the category tabs, the prompt area, Generate (async start and polling, see hooks/use-generation.ts)
 * and the template list. The low-credits notice, the My projects link and the coming-soon notice are
 * here too, and so is the model picker. The blueprint view comes in a later step. The generation
 * status sits right under the Generate button, not below the template
 * list as in the old app, so no scrolling is needed to see it.
 *
 * Nothing here syncs state in an effect. What is selected is worked out while rendering from the
 * catalog plus two small choices (the category and the template the person tapped).
 */
export function HomeScreen({ user }: { user: AuthUser }) {
  const templates = useTemplates(user.id);
  const generation = useGeneration();
  const models = useModels();
  const [modelChoice, setModelChoice] = useState<string | null>(null);
  const modelList = models.data?.models ?? [];
  const busy = generation.isBusy;
  const [categoryChoice, setCategoryChoice] = useState<BlueprintKind>("website");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");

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
  const subtitle =
    selected?.promptMode === "freeform" ? copy.subtitle : "Pick a template and generate a blueprint you can export.";

  const changeCategory = (next: BlueprintKind) => {
    setCategoryChoice(next);
    setSelectedId(null);
  };

  // Tapping the selected card again goes back to the free-text box of the category.
  const selectTemplate = (template: Template) => {
    if (busy) return;
    setSelectedId(selected?.id === template.id ? null : template.id);
  };

  const submit = () => {
    if (selected === null) return;
    void generation.start({
      templateId: selected.id,
      prompt: selected.promptMode === "freeform" ? prompt.trim() : undefined,
      kind: category,
      model: modelChoice ?? undefined,
    });
  };

  const openPlans = () => {
    window.open(APP_LINKS.plans, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="flex flex-col gap-5 pb-8">
      <LowCreditsBanner credits={user.credits} />
      <Link
        href="/projects"
        className="w-fit text-sm font-semibold text-brand underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      >
        My projects
      </Link>

      <div>
        <p className="text-xs font-semibold tracking-widest text-brand">PROMPT TO BLUEPRINT</p>
        <h1 className="mt-2 text-[28px] leading-[1.1] font-bold tracking-tight">
          Turn ideas
          <br />
          <span className="text-brand">into blueprints.</span>
        </h1>
        <p className="mt-3 text-sm text-muted-foreground">{subtitle}</p>
      </div>

      {categories.length > 0 && <CategoryTabs categories={categories} active={category} onChange={changeCategory} disabled={busy} />}

      {modelList.length > 0 && (
        <ModelPicker
          models={modelList}
          selectedModelId={modelChoice}
          onSelect={(model) => setModelChoice(model.id)}
          disabled={busy}
        />
      )}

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
          <PromptCard
            copy={copy}
            template={selected}
            prompt={prompt}
            onChangePrompt={setPrompt}
            canUseFreeform={canUseFreeform}
            onChangeTemplate={() => {
              if (!busy) setSelectedId(null);
            }}
            onSubmit={submit}
            isGenerating={busy}
          />
          <GenerationPanel state={generation.state} onDismiss={generation.reset} />
          <TemplateCatalog
            domains={catalog.domains}
            templates={inView}
            selectedTemplateId={selected?.id ?? null}
            onSelectTemplate={selectTemplate}
            onLockedTemplatePress={openPlans}
          />
        </>
      )}

      <ComingSoonBanner />
    </div>
  );
}
