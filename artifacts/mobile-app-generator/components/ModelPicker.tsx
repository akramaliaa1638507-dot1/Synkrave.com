import { Feather } from "@expo/vector-icons";
import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import type { ModelDefinition } from "@/lib/api";

export interface ModelPickerProps {
  models: readonly ModelDefinition[];
  selectedModelId: string | null;
  onSelect: (model: ModelDefinition) => void;
}

const FALLBACK_MODELS: readonly ModelDefinition[] = [
  { id: "fable-5-1", label: "Fable 5.1", provider: "fable", status: "active", recommended: true },
  { id: "gemini-3-5-pro", label: "Gemini 3.5 Pro", provider: "google", status: "coming_soon", recommended: false },
  { id: "gpt-6-astra", label: "GPT-6 Astra", provider: "openai", status: "coming_soon", recommended: false }
];

export function ModelPicker({ models: remoteModels, selectedModelId, onSelect }: ModelPickerProps) {
  const colors = useColors();
  const [open, setOpen] = useState(false);

  const models = remoteModels && Array.isArray(remoteModels) && remoteModels.length > 0 
    ? remoteModels 
    : FALLBACK_MODELS;
  
  const selected = models.find((m) => m.id === selectedModelId) 
    || models.find((m) => m.recommended) 
    || models[0];

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Model: ${selected?.label ?? "Choose a model"}`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.trigger,
          { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <Feather name="cpu" size={15} color={colors.primary} />
        <Text style={[styles.triggerText, { color: colors.foreground }]}>
          {selected?.label ?? "Choose a model"}
        </Text>
        <Feather name="chevron-down" size={15} color={colors.mutedForeground} />
      </Pressable>

      <Modal animationType="slide" transparent visible={open} onRequestClose={() => setOpen(false)}>
        <View style={styles.overlay}>
          <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.sheetTitle, { color: colors.foreground }]}>Choose a model</Text>
            {models.map((model) => (
              <Pressable
                key={model.id}
                accessibilityRole="button"
                accessibilityState={{ selected: model.id === selected?.id, disabled: model.status === "coming_soon" }}
                disabled={model.status === "coming_soon"}
                onPress={() => {
                  onSelect(model);
                  setOpen(false);
                }}
                style={({ pressed }) => [
                  styles.row,
                  {
                    borderColor: colors.border,
                    opacity: model.status === "coming_soon" ? 0.5 : pressed ? 0.8 : 1,
                  },
                ]}
              >
                <View style={styles.rowText}>
                  <Text style={[styles.rowLabel, { color: colors.foreground }]}>{model.label}</Text>
                  <Text style={[styles.rowProvider, { color: colors.mutedForeground }]}>{model.provider}</Text>
                </View>
                {model.recommended ? (
                  <View style={[styles.badge, { backgroundColor: colors.primary }]}>
                    <Text style={[styles.badgeText, { color: colors.primaryForeground }]}>RECOMMENDED</Text>
                  </View>
                ) : model.status === "coming_soon" ? (
                  <View style={[styles.badge, { backgroundColor: colors.background, borderColor: colors.border, borderWidth: 1 }]}>
                    <Text style={[styles.badgeText, { color: colors.mutedForeground }]}>COMING SOON</Text>
                  </View>
                ) : null}
              </Pressable>
            ))}
            <Pressable accessibilityRole="button" onPress={() => setOpen(false)} style={styles.closeButton}>
              <Text style={{ color: colors.mutedForeground, fontFamily: "Inter_600SemiBold" }}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { alignItems: "center", alignSelf: "flex-start", borderRadius: 20, borderWidth: 1, flexDirection: "row", gap: 8, paddingHorizontal: 14, paddingVertical: 9 },
  triggerText: { fontFamily: "Inter_600SemiBold", fontSize: 13 },
  overlay: { backgroundColor: "rgba(0,0,0,0.6)", flex: 1, justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, gap: 4, padding: 18 },
  sheetTitle: { fontFamily: "Inter_700Bold", fontSize: 17, marginBottom: 8 },
  row: { alignItems: "center", borderRadius: 12, borderWidth: 1, flexDirection: "row", justifyContent: "space-between", marginBottom: 8, minHeight: 56, paddingHorizontal: 14 },
  rowText: { gap: 2 },
  rowLabel: { fontFamily: "Inter_700Bold", fontSize: 15 },
  rowProvider: { fontFamily: "Inter_400Regular", fontSize: 12, textTransform: "capitalize" },
  badge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  badgeText: { fontFamily: "Inter_700Bold", fontSize: 9.5, letterSpacing: 0.8 },
  closeButton: { alignItems: "center", paddingVertical: 10 },
});
