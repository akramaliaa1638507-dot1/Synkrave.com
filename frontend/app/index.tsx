import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BlueprintCatalog } from "@/components/BlueprintCatalog";
import { ComingSoonBanner } from "@/components/ComingSoonBanner";
import { Header } from "@/components/header";
import { ModelPicker } from "@/components/ModelPicker";
import { OutputWorkspace } from "@/components/outputWorkspace";
import { PromptWorkbench } from "@/components/promptWorkbench";
import { useModelCatalog } from "@/hooks/useModelCatalog";
import { useTemplateCatalog } from "@/hooks/useTemplateCatalog";
import { useBlueprintGeneration } from "@/hooks/useBlueprintGeneration";
import type { Template } from "@/lib/api";

const CUSTOM_TEMPLATE_ID = "custom";

const openPlans = () => router.push("/plans");

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { status: templatesStatus, catalog, error: templatesError, reload } = useTemplateCatalog();
  const { status: modelsStatus, models } = useModelCatalog();
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(null);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const generation = useBlueprintGeneration(openPlans);

  // Default landing view is the free-text "Custom Blueprint" prompt box, so the app opens
  // straight into "describe what you want" rather than requiring a template tap first.
  // Simple Grocery Store stays visible and first in the grid below either way — this only
  // changes what's selected by default, it never hides or reorders the free tier's template.
  useEffect(() => {
    if (selectedTemplate === null && catalog) {
      const custom = catalog.templates.find((t) => t.id === CUSTOM_TEMPLATE_ID);
      if (custom) {
        setSelectedTemplate(custom);
      }
    }
    // Only runs once, when the catalog first becomes available and nothing is selected yet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog]);

  const submit = () => {
    if (!selectedTemplate) return;
    generation.run({ templateId: selectedTemplate.id, prompt, model: selectedModelId ?? undefined });
  };

  // Whether THIS ACCOUNT'S TIER can use freeform/custom prompts — derived from the server's
  // own `locked` flag on the custom template, not from which template happens to be selected
  // right now. The previous version of this file checked
  // `selectedTemplate?.promptMode === "freeform"`, which only reflects the currently-viewed
  // template's type, not the account's actual entitlement — so a paying customer viewing a
  // fixed template (e.g. Simple Grocery) was incorrectly shown an "upgrade to unlock custom
  // prompts" nag they had already paid for, and a free account viewing the freeform template
  // would see a live, submittable text box that could only ever fail with a 403 on submit.
  const customTemplate = catalog?.templates.find((t) => t.id === CUSTOM_TEMPLATE_ID);
  const canUseFreeform = customTemplate ? !customTemplate.locked : false;

  return (
    <ScrollView contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 40, gap: 24 }}>
      <Header onPlansPress={openPlans} />
      {modelsStatus === "ready" ? (
        <ModelPicker models={models} selectedModelId={selectedModelId} onSelect={(m) => setSelectedModelId(m.id)} />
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
        canUseFreeform={canUseFreeform}
        onUpgradePress={openPlans}
      />
      {templatesStatus === "ready" && catalog ? (
        <BlueprintCatalog
          domains={catalog.domains}
          templates={catalog.templates}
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
