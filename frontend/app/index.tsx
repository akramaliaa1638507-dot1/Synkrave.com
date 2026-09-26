import { useState } from "react";
import { ScrollView, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BlueprintCatalog } from "@/components/BlueprintCatalog";
import { Header } from "@/components/header";
import { ModelPicker } from "@/components/ModelPicker";
import { OutputWorkspace } from "@/components/outputWorkspace";
import { PromptWorkbench } from "@/components/promptWorkbench";
import { useModelCatalog } from "@/hooks/useModelCatalog";
import { useTemplateCatalog } from "@/hooks/useTemplateCatalog";
import { useBlueprintGeneration } from "@/hooks/useBlueprintGeneration";
import type { Template } from "@/lib/api";

const openPlans = () => router.push("/plans");

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { status: templatesStatus, catalog, error: templatesError, reload } = useTemplateCatalog();
  const { status: modelsStatus, models } = useModelCatalog();
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(null);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const generation = useBlueprintGeneration(openPlans);

  const submit = () => {
    if (!selectedTemplate) return;
    generation.run({ templateId: selectedTemplate.id, prompt, model: selectedModelId ?? undefined });
  };

  return (
    <ScrollView contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 40, gap: 24 }}>
      <Header onPlansPress={openPlans} />
      {modelsStatus === "ready" ? (
        <ModelPicker models={models} selectedModelId={selectedModelId} onSelect={(m) => setSelectedModelId(m.id)} />
      ) : null}
      {templatesStatus === "ready" && catalog ? (
        <BlueprintCatalog
          domains={catalog.domains}
          templates={catalog.templates}
          selectedTemplateId={selectedTemplate?.id ?? null}
          onSelectTemplate={setSelectedTemplate}
          onLockedTemplatePress={openPlans}
        />
      ) : null}
      <PromptWorkbench
        template={selectedTemplate}
        templatesStatus={templatesStatus}
        templatesError={templatesError}
        onRetryTemplates={reload}
        prompt={prompt}
        onChangePrompt={setPrompt}
        onSubmit={submit}
        onCancel={generation.cancel}
        isGenerating={generation.state.status === "running"}
        canUseFreeform={selectedTemplate?.promptMode === "freeform"}
        onUpgradePress={openPlans}
      />
      <OutputWorkspace
        status={generation.state.status}
        result={generation.state.result}
        error={generation.state.error}
        startedAt={generation.state.startedAt}
        onRetry={submit}
        onCancel={generation.cancel}
      />
    </ScrollView>
  );
}
