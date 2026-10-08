import { Feather } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import type { Template, TemplateDomain } from "@/lib/api";

/**
 * Template grid: domain filter chips ("All" + one per server-provided domain), a card per
 * template with lock state, and a "View all" toggle that caps the grid at INITIAL_COUNT until
 * pressed. Locking is decided by the server (`template.locked`) — this component only reads it.
 *
 * Rendered below the prompt box (frontend/app/index.tsx) as a secondary "starter library" —
 * an alternative for people who'd rather start from a ready-made schema than describe their own.
 */

const INITIAL_COUNT = 6;
const ALL_DOMAIN_ID = "all";

export interface BlueprintCatalogProps {
  domains: readonly TemplateDomain[];
  templates: readonly Template[];
  selectedTemplateId: string | null;
  onSelectTemplate: (template: Template) => void;
  onLockedTemplatePress?: (template: Template) => void;
}

export function BlueprintCatalog({
  domains,
  templates,
  selectedTemplateId,
  onSelectTemplate,
  onLockedTemplatePress,
}: BlueprintCatalogProps) {
  const colors = useColors();
  const [activeDomain, setActiveDomain] = useState<string>(ALL_DOMAIN_ID);
  const [expanded, setExpanded] = useState(false);

  // The list handed in can change under us (the parent filters it by blueprint category), so only
  // offer domains that still have a template, and fall back to "All" if the chosen one vanished.
  const availableDomains = useMemo(
    () => domains.filter((domain) => templates.some((t) => t.domain === domain.id)),
    [domains, templates],
  );
  const domainFilter = availableDomains.some((domain) => domain.id === activeDomain) ? activeDomain : ALL_DOMAIN_ID;

  const filtered = useMemo(
    () => (domainFilter === ALL_DOMAIN_ID ? templates : templates.filter((t) => t.domain === domainFilter)),
    [templates, domainFilter],
  );

  const visible = expanded ? filtered : filtered.slice(0, INITIAL_COUNT);
  const hasMore = filtered.length > visible.length;

  const lockedCount = useMemo(() => filtered.filter((t) => t.locked).length, [filtered]);
  const freeCount = filtered.length - lockedCount;

  const chooseDomain = (domainId: string) => {
    setActiveDomain(domainId);
    setExpanded(false);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.headRow}>
        <View>
          <Text style={[styles.eyebrow, { color: colors.primary }]}>STARTER LIBRARY</Text>
          <Text style={[styles.title, { color: colors.foreground }]}>Choose a template</Text>
        </View>
        <Text style={[styles.count, { color: colors.mutedForeground }]}>
          {lockedCount > 0 ? `${freeCount} free · ${lockedCount} locked` : `${freeCount} free`}
        </Text>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        <DomainChip
          label="All"
          active={domainFilter === ALL_DOMAIN_ID}
          onPress={() => chooseDomain(ALL_DOMAIN_ID)}
        />
        {availableDomains.map((domain) => (
          <DomainChip
            key={domain.id}
            label={domain.label}
            active={domainFilter === domain.id}
            onPress={() => chooseDomain(domain.id)}
          />
        ))}
      </ScrollView>

      <View style={styles.grid}>
        {visible.map((template) => (
          <TemplateCard
            key={template.id}
            template={template}
            selected={template.id === selectedTemplateId}
            onPress={() => {
              if (template.locked) {
                onLockedTemplatePress?.(template);
                return;
              }
              onSelectTemplate(template);
            }}
          />
        ))}
      </View>

      {filtered.length === 0 ? (
        <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
          No templates in this category yet.
        </Text>
      ) : null}

      {hasMore || expanded ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setExpanded((current) => !current)}
          style={({ pressed }) => [styles.viewAllButton, { opacity: pressed ? 0.7 : 1 }]}
        >
          <Text style={[styles.viewAllText, { color: colors.primary }]}>
            {expanded ? "Show less" : `View all ${filtered.length}`}
          </Text>
          <Feather name={expanded ? "chevron-up" : "chevron-down"} size={16} color={colors.primary} />
        </Pressable>
      ) : null}
    </View>
  );
}

function DomainChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: active ? colors.primary : colors.card,
          borderColor: active ? colors.primary : colors.border,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <Text style={[styles.chipText, { color: active ? colors.primaryForeground : colors.foreground }]}>
        {label}
      </Text>
    </Pressable>
  );
}

function TemplateCard({
  template,
  selected,
  onPress,
}: {
  template: Template;
  selected: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={template.locked ? `${template.title}, locked` : template.title}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: selected ? colors.accent : colors.card,
          borderColor: selected ? colors.primary : colors.border,
          borderWidth: selected ? 2 : 1,
          padding: selected ? 13 : 14,
          opacity: pressed ? 0.85 : template.locked ? 0.7 : 1,
        },
      ]}
    >
      <View style={styles.cardTop}>
        <View style={[styles.iconWrap, { backgroundColor: colors.accent }]}>
          <Feather name={template.icon as keyof typeof Feather.glyphMap} size={18} color={colors.primary} />
        </View>
        {template.locked ? <Feather name="lock" size={14} color={colors.mutedForeground} /> : null}
        {selected && !template.locked ? (
          <View style={[styles.checkBadge, { backgroundColor: colors.primary }]}>
            <Feather name="check" size={12} color={colors.primaryForeground} />
          </View>
        ) : null}
      </View>
      <Text numberOfLines={2} style={[styles.cardTitle, { color: colors.foreground }]}>
        {template.title}
      </Text>
      <Text numberOfLines={2} style={[styles.cardSummary, { color: colors.mutedForeground }]}>
        {template.summary}
      </Text>
      <View style={styles.tagRow}>
        {template.tags.slice(0, 2).map((tag) => (
          <View key={tag} style={[styles.tag, { borderColor: colors.border }]}>
            <Text style={[styles.tagText, { color: colors.mutedForeground }]}>{tag}</Text>
          </View>
        ))}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  headRow: { alignItems: "flex-start", flexDirection: "row", justifyContent: "space-between" },
  eyebrow: { fontFamily: "Inter_700Bold", fontSize: 12, letterSpacing: 2.2 },
  title: { fontFamily: "Inter_700Bold", fontSize: 20, marginTop: 2 },
  count: { fontFamily: "Inter_500Medium", fontSize: 13, marginTop: 4 },
  chipRow: { gap: 8, paddingRight: 8 },
  chip: { borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 8 },
  chipText: { fontFamily: "Inter_600SemiBold", fontSize: 13 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  card: { borderRadius: 16, borderWidth: 1, gap: 8, minWidth: 160, flexBasis: "47%", flexGrow: 1, padding: 14 },
  cardTop: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  iconWrap: { alignItems: "center", borderRadius: 10, height: 36, justifyContent: "center", width: 36 },
  checkBadge: { alignItems: "center", borderRadius: 10, height: 20, justifyContent: "center", width: 20 },
  cardTitle: { fontFamily: "Inter_700Bold", fontSize: 15, lineHeight: 20 },
  cardSummary: { fontFamily: "Inter_400Regular", fontSize: 12.5, lineHeight: 17 },
  tagRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 },
  tag: { borderRadius: 10, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 2 },
  tagText: { fontFamily: "Inter_500Medium", fontSize: 10.5 },
  emptyText: { fontFamily: "Inter_400Regular", fontSize: 14, paddingVertical: 12, textAlign: "center" },
  viewAllButton: { alignItems: "center", alignSelf: "center", flexDirection: "row", gap: 4, paddingVertical: 8 },
  viewAllText: { fontFamily: "Inter_600SemiBold", fontSize: 13 },
});
