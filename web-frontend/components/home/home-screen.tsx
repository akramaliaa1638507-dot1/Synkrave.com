"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ChevronRight, CircleAlert, LayoutGrid, LoaderCircle, RefreshCw } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CategoryPicker } from "@/components/home/category-picker";
import { GenerationPanel } from "@/components/home/generation-panel";
import { KindLine, type KindLineMode } from "@/components/home/kind-line";
import { LowCreditsBanner } from "@/components/home/low-credits-banner";
import { ModelPicker } from "@/components/home/model-picker";
import { MAX_PROMPT_CHARS, PromptCard } from "@/components/home/prompt-card";
import { TemplateSheet } from "@/components/home/template-sheet";
import { VerifyEmail } from "@/components/home/verify-email";
import { Button } from "@/components/ui/button";
import { useModeA, useStartBuild } from "@/hooks/use-build";
import { BuildReviewSheet } from "@/components/home/build-review-sheet";
import type { CapabilityReport } from "@/lib/api/build";
import { useGeneration } from "@/hooks/use-generation";
import { useGreeting } from "@/hooks/use-greeting";
import { useKeyboardHeight } from "@/hooks/use-keyboard-height";
import { useKindDetection } from "@/hooks/use-kind-detection";
import { useModels } from "@/hooks/use-models";
import { usePhotoAttachments } from "@/hooks/use-photo-attachments";
import { sessionQueryKey } from "@/hooks/use-session";
import { useTemplates } from "@/hooks/use-templates";
import { describeApiError } from "@/lib/api/describe-error";
import { detectKindRequest } from "@/lib/api/detect-kind";
import { readImagesRequest } from "@/lib/api/read-images";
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
 * There is no category pill. What a typed prompt is (website, app, website and app, automation or
 * AI agent) is detected by the server a moment after the person stops typing and shown under the
 * box as "Looks like X . Change" (components/home/kind-line.tsx). When the server is not sure, the
 * person is asked and Generate waits, so no credit is spent on a wrong guess. A template always
 * sets its own category.
 *
 * Photos: with pictures attached, Generate first has the AI read them (POST /api/generate/read-images,
 * paid plans, uses credits), writes what it read into the box after "From your photos:", removes
 * the pictures and stops. The person checks the text and presses Generate again. The pictures are
 * never stored, and the reading is shown before the blueprint's credit is spent. A picture-only
 * prompt (empty text) works the same way.
 *
 * Nothing here syncs state in an effect. What is selected is worked out while rendering from the
 * catalog plus two small choices (the category and the template the person tapped).
 */
export function HomeScreen({ user }: { user: AuthUser }) {
  const templates = useTemplates(user.id);
  const generation = useGeneration();
  // Mode A testers only: the white button starts a real build instead of a blueprint. Everyone else is unchanged.
  const modeA = useModeA(user.id);
  const [review, setReview] = useState<{ report: CapabilityReport; answer: (start: boolean) => void } | null>(null);
  const startBuild = useStartBuild(user.id, (report) => new Promise<boolean>((answer) => setReview({ report, answer })));
  const router = useRouter();
  const models = useModels();
  const greeting = useGreeting(user.displayName);
  const keyboardHeight = useKeyboardHeight();
  const [blueprintPressed, setBlueprintPressed] = useState(false);
  const [modelChoice, setModelChoice] = useState<string | null>(null);
  const modelList = models.data?.models ?? [];
  const busy = generation.isBusy || startBuild.isPending;
  const [categoryChoice, setCategoryChoice] = useState<BlueprintKind>("website");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  // The kind the person chose (Change, the category sheet or an example). It wins over detection.
  const [chosenKind, setChosenKind] = useState<BlueprintKind | null>(null);
  // The five-kinds question under the box: closed, opened by Change, or opened because it was not sure.
  const [chooser, setChooser] = useState<"closed" | "change" | "unsure">("closed");
  const [checkingKind, setCheckingKind] = useState(false);
  const photos = usePhotoAttachments();
  const queryClient = useQueryClient();
  const [reading, setReading] = useState(false);
  const [photoNotice, setPhotoNotice] = useState<string | null>(null);

  const catalog = templates.data;
  const categories = catalog?.categories ?? [];
  const firstCategory = categories[0];
  const knownKind = (kind: BlueprintKind | null): kind is BlueprintKind => kind !== null && categories.some((item) => item.id === kind);

  // The category the template sheet works in (set by the category sheet).
  const sheetCategory: BlueprintKind | null =
    firstCategory === undefined ? null : knownKind(categoryChoice) ? categoryChoice : firstCategory.id;

  // While nothing fixed is picked, the box holds the person's own prompt, and its kind is the one
  // the person chose, else the one the server detected, else the sheet's category.
  const ownPrompt = selectedId === null;
  const detection = useKindDetection(prompt, ownPrompt);
  const promptKind = ownPrompt ? (chosenKind ?? detection.kind) : null;
  const category: BlueprintKind | null = knownKind(promptKind) ? promptKind : sheetCategory;

  const inView: readonly Template[] =
    catalog === undefined
      ? []
      : category === null
        ? catalog.templates
        : catalog.templates.filter((template) => template.category === category);
  const sheetView: readonly Template[] =
    catalog === undefined
      ? []
      : sheetCategory === null
        ? catalog.templates
        : catalog.templates.filter((template) => template.category === sheetCategory);

  // Each category has one describe-your-own template. Finding it by promptMode, not by id, keeps
  // this working for custom, custom-automation and custom-agent.
  const freeform = inView.find((template) => template.promptMode === "freeform") ?? null;
  const selected = inView.find((template) => template.id === selectedId) ?? freeform;
  // Whether this tier can use the free-text prompt, from the server's own flag on the freeform template.
  const canUseFreeform = freeform !== null && !freeform.locked;
  // The box itself always belongs to the sheet's category, so it does not change shape while the
  // detected kind changes under the person's fingers.
  const sheetFreeform = sheetView.find((template) => template.promptMode === "freeform") ?? null;
  const sheetCanUseFreeform = sheetFreeform !== null && !sheetFreeform.locked;

  const copy = CATEGORY_COPY[(ownPrompt ? sheetCategory : category) ?? "website"];
  // The model chip is always shown once the list has loaded, so the person sees which model runs,
  // even while only one model is active. Coming-soon models stay locked in the sheet.
  const hasModels = modelList.length > 0;

  // The camera is off when the plan has no credits to spend on reading (free) or when the chosen
  // model cannot read pictures. Before the model list loads the server decides.
  const chosenModel = modelList.find((model) => model.id === modelChoice) ?? modelList.find((model) => model.recommended);
  const cameraBlockedReason: string | null =
    user.credits === null
      ? "Reading photos is on paid plans. See plans to unlock it, or describe your idea in words."
      : hasModels && chosenModel?.supportsImages !== true
        ? "This model can't read photos. Pick a different model."
        : null;

  const changeCategory = (next: BlueprintKind) => {
    setCategoryChoice(next);
    setSelectedId(null);
    setChosenKind(next);
    setChooser("closed");
  };

  // Tapping the selected card again goes back to the free-text box of the category.
  const selectTemplate = (template: Template) => {
    if (busy) return;
    setSelectedId(selected?.id === template.id ? null : template.id);
  };

  const changePrompt = (value: string) => {
    setPrompt(value);
    setHint(null);
    setPhotoNotice(null);
    if (value.trim() === "") {
      setChosenKind(null);
      setChooser("closed");
    }
  };

  // Generate stays tappable. An empty prompt gets a short message instead of a greyed-out button.
  // For the person's own prompt the kind is settled first, before any credit is used: the chosen
  // one, else the detected one, else the server is asked now, else the person is asked.
  // Pictures first: the AI reads them into the box and the person checks the text. Nothing is
  // generated yet. On any failure the pictures stay, so the person can try again, and the server
  // has charged nothing (it charges only after a successful read).
  const readPhotos = async () => {
    setReading(true);
    setHint(null);
    setPhotoNotice(null);
    try {
      const result = await readImagesRequest({
        images: photos.payload(),
        prompt,
        model: modelChoice ?? undefined,
      });
      const label = "From your photos: ";
      const typed = prompt.trim();
      const joined = typed === "" ? `${label}${result.text}` : `${typed}\n\n${label}${result.text}`;
      const cut = joined.length > MAX_PROMPT_CHARS;
      setPrompt(cut ? joined.slice(0, MAX_PROMPT_CHARS) : joined);
      // What the box says changed, so the kind is worked out again from the new text.
      setChosenKind(null);
      setChooser("closed");
      photos.clear();
      setPhotoNotice(
        `${result.creditsCharged} ${result.creditsCharged === 1 ? "credit was" : "credits were"} used to read your photos. They are not saved. Check the text, then press Generate.${cut ? " The text was shortened to fit." : ""}`,
      );
      void queryClient.invalidateQueries({ queryKey: sessionQueryKey });
    } catch (error) {
      setHint(describeApiError(error, "Couldn't read the photos. Nothing was charged. Try again."));
    } finally {
      setReading(false);
    }
  };

  // asBlueprint: a Mode A tester pressed "Generate Blueprint" instead of "Build".
  const submit = async (asBlueprint = false) => {
    if (selected === null || busy || checkingKind || reading || photos.preparing) return;
    if (selected.promptMode === "freeform" && photos.items.length > 0) {
      if (cameraBlockedReason !== null) {
        setHint(cameraBlockedReason);
        return;
      }
      await readPhotos();
      return;
    }
    if (selected.promptMode !== "freeform") {
      setHint(null);
      void generation.start({
        templateId: selected.id,
        prompt: undefined,
        kind: category,
        model: modelChoice ?? undefined,
      });
      return;
    }
    if (prompt.trim() === "") {
      setHint("Type your idea in the box above, then tap again.");
      // Opens the keyboard, so the tap visibly does something.
      document.querySelector("textarea")?.focus();
      return;
    }
    if (modeA.available && !asBlueprint) {
      setHint(null);
      startBuild.mutate(
        { prompt: prompt.trim() },
        {
          onSuccess: (started) => {
            if (started !== null) router.push(`/build/${encodeURIComponent(started.jobId)}`);
          },
          onError: (error) => setHint(describeApiError(error)),
        },
      );
      return;
    }

    let kind: BlueprintKind | null = chosenKind ?? (detection.settled ? detection.kind : null);
    if (kind === null && !detection.settled) {
      setCheckingKind(true);
      try {
        kind = await detectKindRequest(prompt.trim());
      } catch {
        kind = null;
      } finally {
        setCheckingKind(false);
      }
    }
    if (!knownKind(kind)) {
      setChooser("unsure");
      return;
    }

    const target = catalog?.templates.find((item) => item.category === kind && item.promptMode === "freeform");
    if (target === undefined) {
      setChooser("unsure");
      return;
    }
    if (target.locked) {
      openPlans();
      return;
    }
    setChosenKind(kind);
    setHint(null);
    void generation.start({
      templateId: target.id,
      prompt: prompt.trim(),
      kind,
      model: modelChoice ?? undefined,
    });
  };

  const pickExample = (example: string) => {
    setSelectedId(null);
    changePrompt(example);
    // An example belongs to the category it was listed under, so there is nothing to detect.
    setChosenKind(sheetCategory);
    setSheetOpen(false);
  };

  const openPlans = () => {
    window.open(APP_LINKS.plans, "_blank", "noopener,noreferrer");
  };

  // The line under the box. It only exists for the person's own prompt: the question when it is
  // open, otherwise once the prompt is long enough.
  const shownKind = chosenKind ?? detection.kind;
  const kindMode: KindLineMode | null = !ownPrompt
    ? null
    : chooser !== "closed"
      ? "choose"
      : !detection.active
        ? null
        : shownKind !== null
          ? "sure"
          : detection.settled
            ? "choose"
            : "checking";
  const kindUnsure = kindMode === "choose" && chosenKind === null && (chooser === "unsure" || chooser === "closed");

  const modelSlot = hasModels ? (
    <ModelPicker compact models={modelList} selectedModelId={modelChoice} onSelect={(model) => setModelChoice(model.id)} disabled={busy} />
  ) : null;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 md:mx-auto md:h-auto md:max-w-2xl md:gap-4">
      <h1 className="hidden text-3xl font-semibold tracking-tight md:block">
        Turn ideas <span className="text-brand">into blueprints.</span>
      </h1>

      <LowCreditsBanner credits={user.credits} />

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
                <Image
                  src="/logo-mark.png"
                  alt=""
                  width={72}
                  height={65}
                  priority
                  className="opacity-90 [@media(max-height:760px)]:hidden"
                />
                {greeting !== null && <p className="text-xl font-semibold tracking-tight">{greeting}</p>}
                <p className="text-sm text-muted-foreground">Describe your idea. Build the full project, or get a blueprint first.</p>
              </>
            )}
          </div>

          <PromptCard
            copy={copy}
            template={ownPrompt ? sheetFreeform : selected}
            prompt={prompt}
            onChangePrompt={changePrompt}
            canUseFreeform={ownPrompt ? sheetCanUseFreeform : canUseFreeform}
            onChangeTemplate={() => {
              if (!busy) setSelectedId(null);
            }}
            modelSlot={modelSlot}
            isGenerating={busy || reading}
            photos={photos}
            cameraBlockedReason={cameraBlockedReason}
            photoNotice={photoNotice}
          />

          {kindMode !== null && (
            <KindLine
              mode={kindMode}
              kind={chosenKind ?? detection.kind}
              chosen={chosenKind !== null}
              unsure={kindUnsure}
              categories={categories}
              onChange={() => setChooser("change")}
              onChoose={(next) => {
                setChosenKind(next);
                setChooser("closed");
              }}
            />
          )}

          <GenerationPanel state={generation.state} onDismiss={generation.reset} onRetrySave={() => void generation.retrySave()} />

          {generation.state.phase === "failed" && generation.state.code === "email_not_verified" && (
            <VerifyEmail onVerified={generation.reset} />
          )}

          {hint !== null && (
            <p role="status" className="shrink-0 text-center text-sm text-muted-foreground">
              {hint}
            </p>
          )}

          <Button
            size="lg"
            disabled={selected === null || busy || checkingKind || reading || photos.preparing}
            variant={user.tier === "free" || blueprintPressed ? "outline" : "default"}
            onClick={() => {
              // A free account can't build, so this button opens the plans instead.
              if (user.tier === "free" && modeA.available && selected?.promptMode === "freeform") {
                window.location.assign("/plans");
                return;
              }
              setBlueprintPressed(false);
              void submit();
            }}
            aria-busy={busy || checkingKind || reading}
            className="h-12 w-full shrink-0 rounded-xl text-base"
          >
            {(busy || checkingKind || reading) && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
            {reading
              ? "Reading your photos"
              : modeA.available && selected?.promptMode === "freeform"
                ? user.tier === "free"
                  ? "🔒 Build Full Project · Paid plan"
                  : "Build Full Project"
                : "Blueprint Only"}
          </Button>

          {modeA.available && selected?.promptMode === "freeform" && (
            <Button
              size="lg"
              variant={user.tier === "free" || blueprintPressed ? "default" : "outline"}
              disabled={selected === null || busy || checkingKind || reading || photos.preparing}
              onClick={() => {
                setBlueprintPressed(true);
                void submit(true);
              }}
              className="h-12 w-full shrink-0 rounded-xl text-base"
            >
              Blueprint Only
            </Button>
          )}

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

          <BuildReviewSheet
            report={review?.report ?? null}
            onAnswer={(start) => {
              review?.answer(start);
              setReview(null);
            }}
          />
          <TemplateSheet
            open={sheetOpen}
            onOpenChange={setSheetOpen}
            domains={catalog.domains}
            templates={sheetView}
            selectedTemplateId={selected?.id ?? null}
            onSelectTemplate={(template) => {
              selectTemplate(template);
              setSheetOpen(false);
            }}
            onLockedTemplatePress={openPlans}
            examples={sheetCanUseFreeform ? copy.examples : []}
            onPickExample={pickExample}
          />
        </>
      )}
    </div>
  );
}
