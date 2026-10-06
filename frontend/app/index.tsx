import { useEffect, useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BlueprintCatalog } from "@/components/BlueprintCatalog";
import { CategoryTabs } from "@/components/CategoryTabs";
import { ComingSoonBanner } from "@/components/ComingSoonBanner";
import { Header } from "@/components/header";
import { ModelPicker } from "@/components/ModelPicker";
import { OutputWorkspace } from "@/components/outputWorkspace";
import { PromptWorkbench } from "@/components/promptWorkbench";
import { useModelCatalog } from "@/hooks/useModelCatalog";
import { useTemplateCatalog } from "@/hooks/useTemplateCatalog";
import { useBlueprintGeneration } from "@/hooks/useBlueprintGeneration";
import type { BlueprintKind, Template } from "@/lib/api";

const openPlans = () => router.push("/plans");

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { status: templatesStatus, catalog, error: templatesError, reload } = useTemplateCatalog();
  const { status: modelsStatus, models } = useModelCatalog();
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(null);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<BlueprintKind>("website");
  const [prompt, setPrompt] = useState("");
  const generation = useBlueprintGeneration(openPlans);

  const isRunning = generation.state.status === "running";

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
    <ScrollView contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 40, gap: 24 }}>
      <Header />
      {modelsStatus === "ready" ? (
        <ModelPicker models={models} selectedModelId={selectedModelId} onSelect={(m) => setSelectedModelId(m.id)} />
      ) : null}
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
          onSelectTemplate={setSelectedTemplate}
          onLockedTemplatePress={openPlans}
        />
      ) : null}
      <OutputWorkspace
        status={generation.state.status}
        result={generation.state.result}
        error={generation.state.error}
        startedAt={generation.state.startedAt}
        onRetry={submit}
        onCancel={generation.cancel}
      />
      {/* Every tier sees this — previously only visible on /plans, so most users never saw it. */}
      <ComingSoonBanner />
    </ScrollView>
  );
      }
