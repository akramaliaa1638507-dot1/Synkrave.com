import { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, View, Pressable, Text } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BlueprintCatalog } from "@/components/BlueprintCatalog";
import { CategoryTabs } from "@/components/CategoryTabs";
import { ComingSoonBanner } from "@/components/ComingSoonBanner";
import { EditPanel } from "@/components/EditPanel";
import { Header } from "@/components/header";
import { HelperChat } from "@/components/HelperChat";
import { LowCreditsBanner } from "@/components/LowCreditsBanner";
import { ModelPicker } from "@/components/ModelPicker";
import { OutputWorkspace } from "@/components/outputWorkspace";
import { PromptWorkbench } from "@/components/promptWorkbench";
import { useModelCatalog } from "@/hooks/useModelCatalog";
import { useTemplateCatalog } from "@/hooks/useTemplateCatalog";
import { useBlueprintGeneration } from "@/hooks/useBlueprintGeneration";
import { useProjectEdit } from "@/hooks/useProjectEdit";
import { useColors } from "@/hooks/useColors";
import { useSession } from "@/lib/session";
import type { BlueprintKind, GenerateResult, Template } from "@/lib/api";

const openPlans = () => router.push("/plans");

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
  const generation = useBlueprintGeneration(openPlans);
  const { state: session } = useSession();
  const editing = useProjectEdit({ onUpgrade: openPlans, getModel: () => selectedModelId ?? undefined });

  const isRunning = generation.state.status === "running";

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
  const category: BlueprintKind | null = categoryMode
    ? categories.some((item) => item.id === activeCategory)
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

  const submit = () => {
    if (!selectedTemplate) return;
    generation.run({
      templateId: selectedTemplate.id,
      prompt,
      model: selectedModelId ?? undefined,
      // Only ask for a category blueprint when the server said it has categories.
      ...(category !== null ? { schemaVersion: 2 as const } : {}),
    });
  };

  // Whether THIS ACCOUNT'S TIER can use freeform prompts, taken from the server's own `locked`
  // flag on the category's freeform template, not from which template is selected right now.
  const canUseFreeform = freeformTemplate ? !freeformTemplate.locked : false;

  return (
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
            onChange={setActiveCategory}
            disabled={isRunning}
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
        onChangePrompt={setPrompt}
        onSubmit={submit}
        onCancel={generation.cancel}
        isGenerating={isRunning}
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
          onRetry={submit}
          onCancel={generation.cancel}
        />
      </View>
      {generation.state.status === "succeeded" ? (
        <EditPanel
          state={editing.state}
          canEdit={canEditByChat}
          onSubmit={(instruction) => void editing.edit(instruction)}
          onUpgradePress={openPlans}
          onFix={editing.fix}
        />
      ) : null}
      {/* Every tier sees this — previously only visible on /plans, so most users never saw it. */}
      <ComingSoonBanner />
      <HelperChat visible={helpOpen} onClose={() => setHelpOpen(false)} />
    </ScrollView>
  );
    }
