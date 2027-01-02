import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Platform, ScrollView, View, Pressable, Text } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BottomTabBar } from "@/components/BottomTabBar";
import { BlueprintCatalog } from "@/components/BlueprintCatalog";
import { CategoryTabs } from "@/components/CategoryTabs";
import { EditPanel } from "@/components/EditPanel";
import { Header } from "@/components/header";
import { HelperChat } from "@/components/HelperChat";
import { KindLine, type KindLineMode } from "@/components/KindLine";
import { LowCreditsBanner } from "@/components/LowCreditsBanner";
import { ModelPicker } from "@/components/ModelPicker";
import { OutputWorkspace } from "@/components/outputWorkspace";
import { PhotoButtons, PhotoStrip } from "@/components/PhotoStrip";
import { MAX_PROMPT_CHARS, PromptWorkbench } from "@/components/promptWorkbench";
import { CATEGORY_COPY } from "@/constants/categoryCopy";
import { useModelCatalog } from "@/hooks/useModelCatalog";
import { useTemplateCatalog } from "@/hooks/useTemplateCatalog";
import { useBlueprintGeneration } from "@/hooks/useBlueprintGeneration";
import { useProjectEdit } from "@/hooks/useProjectEdit";
import { useModeA } from "@/hooks/useModeA";
import { startBuildFromPrompt, type CapabilityReport } from "@/lib/buildApi";
import { VerifyEmail } from "@/components/VerifyEmail";
import { useColors } from "@/hooks/useColors";
import { useKindDetection } from "@/hooks/useKindDetection";
import { usePhotoAttachments } from "@/hooks/usePhotoAttachments";
import { api, userFacingMessage, type BlueprintKind, type GenerateResult, type Template } from "@/lib/api";
import { useSession } from "@/lib/session";

const openPlans = () => router.push("/plans");

/** Says what will work and what will not, before the build spends any credits. */
function confirmBuild(report: CapabilityReport): Promise<boolean> {
  const message = [
    ["Will work", report.works],
    ["Demo only", report.demoOnly],
    ["Not supported", report.notSupported],
  ]
    .filter(([, lines]) => lines.length > 0)
    .map(([title, lines]) => `${title as string}:\n- ${(lines as string[]).join("\n- ")}`)
    .join("\n\n");
  // Alert shows nothing in the web build of the app.
  if (Platform.OS === "web") return Promise.resolve(window.confirm(`Before you build\n\n${message}`));
  return new Promise((resolve) => {
    Alert.alert("Before you build", message, [
      { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
      { text: "Start build", onPress: () => resolve(true) },
    ], { cancelable: false });
  });
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const { status: templatesStatus, catalog, error: templatesError, reload } = useTemplateCatalog();
  const { status: modelsStatus, models } = useModelCatalog();
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(null);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<BlueprintKind>("website");
  const [prompt, setPrompt] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);
  // The kind the person chose (a tab, Change or an example). It wins over what the server detected.
  const [chosenKind, setChosenKind] = useState<BlueprintKind | null>(null);
  // The kinds question under the box: closed, opened by Change, or opened because the server was not sure.
  const [chooser, setChooser] = useState<"closed" | "change" | "unsure">("closed");
  const [checkingKind, setCheckingKind] = useState(false);
  const [reading, setReading] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [photoNotice, setPhotoNotice] = useState<string | null>(null);
  const photos = usePhotoAttachments();
  const generation = useBlueprintGeneration(openPlans);
  const { state: session } = useSession();
  const editing = useProjectEdit({ onUpgrade: openPlans, getModel: () => selectedModelId ?? undefined });

  const modeA = useModeA();
  const [startingBuild, setStartingBuild] = useState(false);
  const isRunning = generation.state.status === "running" || startingBuild;

  // Credits change when a run or an edit finishes. Refresh the user then, so the low-credits
  // notice and the Upgrade button update at once instead of waiting for the next background check.
  const { refreshUser } = useSession();
  useEffect(() => {
    const busy =
      generation.state.status === "running" ||
      editing.state.status === "opening" ||
      editing.state.status === "editing";
    if (!busy) {
      refreshUser().catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generation.state.status, editing.state.status]);

  // The output sits below the prompt and the whole template list. Without this, tapping Generate
  // leaves the person looking at the form while the progress and the result appear off screen.
  // Scroll once per state change: when a run starts, and when it ends (success or failure).
  const scrollRef = useRef<ScrollView>(null);
  const outputY = useRef(0);
  useEffect(() => {
    const status = generation.state.status;
    if (status === "idle") {
      return;
    }
    const timer = setTimeout(() => {
      scrollRef.current?.scrollTo({ y: Math.max(0, outputY.current - 12), animated: true });
    }, 80);
    return () => clearTimeout(timer);
  }, [generation.state.status]);

  // Paid plans are the monthly ones. The server enforces this too; the UI only avoids showing a
  // box that can't work.
  const canEditByChat = session.user?.plan.limit.kind === "monthly";

  // A finished category blueprint is saved as a project so it can be edited by chat. Saving is
  // free on every plan and safe to repeat. Starting a new run (or leaving "succeeded") clears it.
  const generated = generation.state.result;
  const generatedId = generated?.generationId;
  useEffect(() => {
    if (generation.state.status === "succeeded" && generatedId && generated?.kind !== undefined) {
      void editing.open(generatedId);
    } else {
      editing.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generation.state.status, generatedId]);

  // Show the latest edited blueprint instead of the one the first run produced.
  const shownResult = useMemo<GenerateResult | null>(() => {
    if (generated === null || editing.state.projectId === null || editing.state.blueprint === null) {
      return generated;
    }
    return { ...generated, blueprint: editing.state.blueprint };
  }, [generated, editing.state.projectId, editing.state.blueprint]);

  // The server decides whether category blueprints exist. An older server sends no `categories`,
  // and then the screen behaves exactly as before: one list, original wording, no schemaVersion.
  const categories = catalog?.categories;
  const categoryMode = categories !== undefined && categories.length > 0;
  const knownKind = (kind: BlueprintKind | null): kind is BlueprintKind =>
    kind !== null && categories !== undefined && categories.some((item) => item.id === kind);

  // While the free-text box is the selected template, its kind is the one the person chose, else the
  // one the server detected a moment after typing stopped. A fixed template always sets its own kind.
  const ownPrompt = selectedTemplate === null || selectedTemplate.promptMode === "freeform";
  const detection = useKindDetection(prompt, ownPrompt && categoryMode);
  const promptKind = ownPrompt ? (chosenKind ?? detection.kind) : null;
  const category: BlueprintKind | null = categoryMode
    ? knownKind(promptKind)
      ? promptKind
      : categories.some((item) => item.id === activeCategory)
        ? activeCategory
        : categories[0].id
    : null;

  // Templates shown for the current category (or all of them talking to an older server).
  const templatesInView = useMemo<readonly Template[]>(() => {
    if (!catalog) {
      return [];
    }
    return category === null ? catalog.templates : catalog.templates.filter((t) => t.category === category);
  }, [catalog, category]);

  // Each category has exactly one freeform ("describe your own") template. Finding it by
  // promptMode, not by id, keeps this working for custom, custom-automation and custom-agent.
  const freeformTemplate = templatesInView.find((t) => t.promptMode === "freeform");

  // Default landing view is the free-text prompt box of the current category. When the person
  // switches category, the selection moves to that category's own freeform template.
  useEffect(() => {
    if (!catalog) {
      return;
    }
    const outOfCategory = category !== null && selectedTemplate !== null && selectedTemplate.category !== category;
    if (selectedTemplate === null || outOfCategory) {
      setSelectedTemplate(freeformTemplate ?? null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, category]);

  // Tapping a template card selects it. Tapping the card that is already selected un-selects it
  // and returns to the default view: the free-text prompt box of the current category.
  const handleSelectTemplate = (template: Template) => {
    if (selectedTemplate?.id === template.id) {
      setSelectedTemplate(freeformTemplate ?? null);
      return;
    }
    setSelectedTemplate(template);
  };

  // Tabs are the manual choice of kind. It wins over detection.
  const handleTab = (kind: BlueprintKind) => {
    setActiveCategory(kind);
    setChosenKind(kind);
    setChooser("closed");
  };

  const changePrompt = (value: string) => {
    setPrompt(value);
    setHint(null);
    setPhotoNotice(null);
    if (value.trim() === "") {
      setChosenKind(null);
      setChooser("closed");
    } else if (category !== null && CATEGORY_COPY[category].examples.includes(value)) {
      // An example belongs to the kind it was listed under, so there is nothing to detect.
      setChosenKind(category);
    }
  };

  // The camera is off on the free plan (reading uses credits) and for a model that cannot read
  // pictures. Before the model list loads the server decides.
  const chosenModel = models.find((m) => m.id === selectedModelId) ?? models.find((m) => m.recommended);
  const cameraBlockedReason: string | null =
    session.user?.credits === null
      ? "Reading photos is on paid plans. See plans to unlock it, or describe your idea in words."
      : modelsStatus === "ready" && chosenModel?.supportsImages !== true
        ? "This model can't read photos. Pick a different model."
        : null;

  // Pictures first: the AI reads them into the box and the person checks the text. Nothing is
  // generated yet. On any failure the pictures stay and the server has charged nothing.
  const readPhotos = async () => {
    setReading(true);
    setHint(null);
    setPhotoNotice(null);
    try {
      const result = await api.readImages({
        images: photos.payload(),
        prompt,
        model: selectedModelId ?? undefined,
      });
      const label = "From your photos: ";
      const typed = prompt.trim();
      const joined = typed === "" ? `${label}${result.text}` : `${typed}\n\n${label}${result.text}`;
      const cut = joined.length > MAX_PROMPT_CHARS;
      setPrompt(cut ? joined.slice(0, MAX_PROMPT_CHARS) : joined);
      // The text changed, so the kind is worked out again from the new text.
      setChosenKind(null);
      setChooser("closed");
      photos.clear();
      const word = result.creditsCharged === 1 ? "credit was" : "credits were";
      setPhotoNotice(
        `${result.creditsCharged} ${word} used to read your photos. They are not saved. Check the text, then press Generate.${cut ? " The text was shortened to fit." : ""}`,
      );
      void refreshUser().catch(() => {});
    } catch (error) {
      setHint(userFacingMessage(error, "Couldn't read the photos. Nothing was charged. Try again."));
    } finally {
      setReading(false);
    }
  };

  // Generate stays tappable: an empty prompt gets a short message instead of a greyed-out button.
  // For the person's own prompt the kind is settled before any credit is used: the chosen one, else
  // the detected one, else the server is asked now, else the person is asked.
  // asBlueprint: a Mode A tester pressed "Generate Blueprint" instead of "Build".
  const submit = async (asBlueprint = false) => {
    if (!selectedTemplate || isRunning || checkingKind || reading || photos.picking) return;
    const model = selectedModelId ?? undefined;

    if (selectedTemplate.promptMode === "freeform" && photos.items.length > 0) {
      if (cameraBlockedReason !== null) {
        setHint(cameraBlockedReason);
        return;
      }
      await readPhotos();
      return;
    }

    if (!categoryMode) {
      // Older server: one list, no kinds.
      setHint(null);
      void generation.run({
        templateId: selectedTemplate.id,
        kind: null,
        model,
        ...(selectedTemplate.promptMode === "freeform" ? { prompt } : {}),
      });
      return;
    }

    if (selectedTemplate.promptMode !== "freeform") {
      setHint(null);
      void generation.run({ templateId: selectedTemplate.id, kind: selectedTemplate.category ?? category, model });
      return;
    }

    if (prompt.trim() === "") {
      setHint("Describe what you want to build first.");
      return;
    }

    // Mode A testers build a real project. The server works out the kind and says so if it cannot.
    if (modeA && !asBlueprint) {
      setHint(null);
      setStartingBuild(true);
      try {
        const jobId = await startBuildFromPrompt(prompt.trim(), model, confirmBuild);
        if (jobId !== null) router.push(`/build/${jobId}`);
      } catch (error) {
        setHint(userFacingMessage(error));
      } finally {
        setStartingBuild(false);
      }
      return;
    }

    let kind: BlueprintKind | null = chosenKind ?? (detection.settled ? detection.kind : null);
    if (kind === null && !detection.settled) {
      setCheckingKind(true);
      try {
        kind = await api.detectKind(prompt.trim());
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
    void generation.run({ templateId: target.id, prompt: prompt.trim(), kind, model });
  };

  // The line under the box. It only exists for the person's own prompt: the question when it is
  // open, otherwise once the prompt is long enough for the server to look at.
  const shownKind = chosenKind ?? detection.kind;
  const kindMode: KindLineMode | null =
    !ownPrompt || !categoryMode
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

  // Whether THIS ACCOUNT'S TIER can use freeform prompts, taken from the server's own `locked`
  // flag on the category's freeform template, not from which template is selected right now.
  const canUseFreeform = freeformTemplate ? !freeformTemplate.locked : false;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView ref={scrollRef} style={{ backgroundColor: colors.background }} contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 40, gap: 24 }}>
        <Header onHelpPress={() => setHelpOpen(true)} />
        <LowCreditsBanner />
        <Pressable accessibilityRole="button" onPress={() => router.push("/projects")} style={{ alignSelf: "flex-start" }}>
          <Text style={{ color: colors.primary, fontWeight: "600" }}>My projects</Text>
        </Pressable>
        {categoryMode && category !== null ? (
          <View>
            <CategoryTabs
              categories={categories}
              active={category}
              onChange={handleTab}
              disabled={isRunning || reading}
            />
          </View>
        ) : null}
        {modelsStatus === "ready" ? (
          <ModelPicker models={models} selectedModelId={selectedModelId} onSelect={(m) => setSelectedModelId(m.id)} />
        ) : null}
        <PromptWorkbench
          template={selectedTemplate}
          category={category}
          templatesStatus={templatesStatus}
          templatesError={templatesError}
          onRetryTemplates={reload}
          prompt={prompt}
          onChangePrompt={changePrompt}
          onSubmit={() => void submit()}
          onCancel={generation.cancel}
          isGenerating={isRunning || reading || checkingKind}
          busyLabel={reading ? "Reading your photos" : checkingKind ? "Checking what this is" : startingBuild ? "Starting your build" : undefined}
          submitLabel={modeA && selectedTemplate?.promptMode === "freeform" ? "Build Full Project" : undefined}
          onSecondarySubmit={modeA && selectedTemplate?.promptMode === "freeform" ? () => void submit(true) : undefined}
          hideCancel={startingBuild}
          allowEmptySubmit
          footerSlot={
            <PhotoButtons
              photos={photos}
              disabled={isRunning || reading}
              blockedReason={cameraBlockedReason}
              onBlocked={setHint}
            />
          }
          belowBoxSlot={
            <View style={{ gap: 10 }}>
              <PhotoStrip photos={photos} disabled={isRunning || reading} notice={photoNotice} />
              {kindMode !== null ? (
                <KindLine
                  mode={kindMode}
                  kind={chosenKind ?? detection.kind}
                  chosen={chosenKind !== null}
                  unsure={kindUnsure}
                  categories={categories ?? []}
                  onChange={() => setChooser("change")}
                  onChoose={(next) => {
                    handleTab(next);
                  }}
                />
              ) : null}
              {hint !== null ? (
                <Text accessibilityLiveRegion="polite" style={{ color: colors.mutedForeground, fontSize: 13, paddingHorizontal: 4 }}>
                  {hint}
                </Text>
              ) : null}
            </View>
          }
          canUseFreeform={canUseFreeform}
          onUpgradePress={openPlans}
        />
        {templatesStatus === "ready" && catalog ? (
          <BlueprintCatalog
            domains={catalog.domains}
            templates={templatesInView}
            selectedTemplateId={selectedTemplate?.id ?? null}
            onSelectTemplate={handleSelectTemplate}
            onLockedTemplatePress={openPlans}
          />
        ) : null}
        <View onLayout={(event) => { outputY.current = event.nativeEvent.layout.y; }}>
          <OutputWorkspace
            status={generation.state.status}
            result={shownResult}
            error={generation.state.error}
            startedAt={generation.state.startedAt}
            onRetry={() => void submit()}
            onCancel={generation.cancel}
          />
        </View>
        {generation.state.errorCode === "email_not_verified" ? <VerifyEmail onVerified={generation.reset} /> : null}
        {generation.state.status === "succeeded" ? (
          <EditPanel
            state={editing.state}
            canEdit={canEditByChat}
            onAsk={(instruction) => void editing.ask(instruction)}
            onAccept={(turnId) => void editing.accept(turnId)}
            onReject={(turnId) => void editing.reject(turnId)}
            onRunAgain={(turnId) => void editing.runAgain(turnId)}
            onUpgradePress={openPlans}
            onFix={editing.askFix}
          />
        ) : null}
        {/* Every tier sees this — previously only visible on /plans, so most users never saw it. */}
        <HelperChat visible={helpOpen} onClose={() => setHelpOpen(false)} />
      </ScrollView>
    )
      <BottomTabBar active="create" />
    </View>
  );
    }
