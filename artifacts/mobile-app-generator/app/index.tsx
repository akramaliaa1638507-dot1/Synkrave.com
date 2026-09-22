import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import { useModelCatalog } from "@/hooks/useModelCatalog";
import { useTemplateCatalog } from "@/hooks/useTemplateCatalog";
import { ModelPicker } from "@/components/ModelPicker";

export default function HomeScreen() {
  const colors = useColors();
  const { status: modelStatus, models, reload: reloadModels } = useModelCatalog();
  const { status: templateStatus, catalog, reload: reloadTemplates } = useTemplateCatalog();
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);

  const domains = catalog?.domains || [];
  const templates = catalog?.templates || [];

  if (modelStatus === "loading" || templateStatus === "loading") {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { borderColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.foreground }]}>Synkrave</Text>
        <ModelPicker
          models={models || []}
          selectedModelId={selectedModelId}
          onSelect={(m) => setSelectedModelId(m.id)}
        />
      </View>

      <FlatList
        data={templates}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={() => (
          <View style={styles.domainsContainer}>
            {domains.map((domain) => (
              <View key={domain.id} style={[styles.domainBadge, { backgroundColor: colors.accent }]}>
                <Text style={{ color: colors.primary }}>{domain.label}</Text>
              </View>
            ))}
          </View>
        )}
        renderItem={({ item }) => (
          <Pressable style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, { color: colors.foreground }]}>{item.title}</Text>
            <Text style={{ color: colors.mutedForeground }}>{item.summary}</Text>
          </Pressable>
        )}
        ListEmptyComponent={() => (
          <View style={styles.center}>
            <Text style={{ color: colors.mutedForeground }}>No templates available right now.</Text>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  center: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingBottom: 16, borderWidth: 1, borderTopWidth: 0, borderLeftWidth: 0, borderRightWidth: 0, marginBottom: 16 },
  title: { fontSize: 24, fontWeight: "bold" },
  domainsContainer: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 },
  domainBadge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 },
  card: { padding: 16, borderRadius: 12, borderWidth: 1, marginBottom: 12 },
  cardTitle: { fontSize: 16, fontWeight: "bold", marginBottom: 4 }
});
