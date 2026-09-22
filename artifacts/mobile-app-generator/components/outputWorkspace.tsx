import { Feather } from "@expo/vector-icons";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useToast } from "@/components/ui/Toast";
import { useColors } from "@/hooks/useColors";
import type { GenerateResult } from "@/lib/api";
import { checkBlueprint } from "@/lib/blueprintCheck";
import { copyText, deliverExportFile, toExportFile } from "@/lib/blueprintExport";
import type { GenerationStatus } from "@/lib/generationController";

/**
 * Shows the outcome of a generation. It sits directly under the prompt so the result is on
 * screen the moment it is ready.
 *
 * States: nothing yet, running (with elapsed time and Cancel), failed (with Retry), and the result.
 *
 * The result view has:
 * - counts for entities, fields, endpoints, pages and flows
 * - a schema check that runs on the device (duplicates, missing ids, empty tables) and lists what it finds
 * - the blueprint as JSON, and download (browser) or share (phone), plus copy on the web
 * - GitHub and Bitbucket export buttons. They are only active when the parent passes `onExport`.
 *   Until then they say so, instead of pretending to work.
 */

export type ExportChannel = "github" | "bitbucket";

export interface OutputWorkspaceProps {
  status: GenerationStatus;
  result: GenerateResult | null;
  error: string | null;
  startedAt: number | null;
  onRetry?: () => void;
  onCancel?: () => void;
  /** When set, the GitHub and Bitbucket buttons are active. */
  onExport?: (channel: ExportChannel, result: GenerateResult) => void;
}

const MAX_DISPLAY_CHARS = 20_000;
const MONO = Platform.select({
  ios: "Menlo",
  android: "monospace",
  default: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
});

function useElapsedSeconds(startedAt: number | null, active: boolean): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!active || startedAt === null) {
      return undefined;
    }
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active, startedAt]);

  if (!active || startedAt === null) {
    return 0;
  }
  return Math.max(0, Math.floor((now - startedAt) / 1000));
}

const STATUS_LABEL: Record<GenerationStatus, string> = {
  idle: "EMPTY",
  running: "RUNNING",
  succeeded: "READY",
  failed: "FAILED",
};

export function OutputWorkspace({ status, result, error, startedAt, onRetry, onCancel, onExport }: OutputWorkspaceProps) {
  const colors = useColors();
  const elapsed = useElapsedSeconds(startedAt, status === "running");

  const tone =
    status === "succeeded" ? "#4ADE80" : status === "failed" ? colors.destructive : status === "running" ? colors.primary : colors.mutedForeground;

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <View>
          <Text style={[styles.eyebrow, { color: colors.mutedForeground }]}>WORKSPACE</Text>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.foreground }]}>
            Blueprint
          </Text>
        </View>
        <View style={[styles.statusPill, { borderColor: tone }]}>
          <View style={[styles.statusDot, { backgroundColor: tone }]} />
          <Text style={[styles.statusText, { color: tone }]}>{STATUS_LABEL[status]}</Text>
        </View>
      </View>

      {status === "idle" ? (
        <StateCard icon="layers" title="Your blueprint will appear here">
          <Text style={[styles.body, { color: colors.mutedForeground }]}>
            Generate one to see its entities, endpoints, pages and flows as JSON.
          </Text>
        </StateCard>
      ) : null}

      {status === "running" ? (
        <View
          accessibilityLiveRegion="polite"
          style={[styles.stateCard, { backgroundColor: colors.card, borderColor: colors.border }]}
        >
          <ActivityIndicator color={colors.primary} size="large" />
          <Text style={[styles.stateTitle, { color: colors.foreground }]}>Designing your blueprint</Text>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>
            {elapsed}s elapsed. Larger blueprints can take a minute.
          </Text>
          {onCancel ? (
            <Pressable accessibilityRole="button" onPress={onCancel} style={styles.linkButton}>
              <Text style={[styles.link, { color: colors.mutedForeground }]}>Cancel</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {status === "failed" ? (
        <View
          accessibilityLiveRegion="assertive"
          style={[styles.stateCard, { backgroundColor: colors.card, borderColor: colors.destructive }]}
        >
          <Feather name="alert-circle" size={28} color={colors.destructive} />
          <Text style={[styles.stateTitle, { color: colors.foreground }]}>That didn't work</Text>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>
            {error ?? "Something went wrong. Please try again."}
          </Text>
          {onRetry ? (
            <Pressable
              accessibilityRole="button"
              onPress={onRetry}
              style={({ pressed }) => [
                styles.secondaryButton,
                { borderColor: colors.border, opacity: pressed ? 0.75 : 1 },
              ]}
            >
              <Feather name="refresh-cw" size={15} color={colors.primary} />
              <Text style={[styles.secondaryText, { color: colors.primary }]}>Try again</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {status === "succeeded" && result !== null ? <ResultView result={result} onExport={onExport} /> : null}
    </View>
  );
}

function StateCard({
  icon,
  title,
  children,
}: {
  icon: keyof typeof Feather.glyphMap;
  title: string;
  children: ReactNode;
}) {
  const colors = useColors();

  return (
    <View style={[styles.stateCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={[styles.stateIcon, { backgroundColor: colors.accent }]}>
        <Feather name={icon} size={24} color={colors.primary} />
      </View>
      <Text style={[styles.stateTitle, { color: colors.foreground }]}>{title}</Text>
      {children}
    </View>
  );
}

function ResultView({
  result,
  onExport,
}: {
  result: GenerateResult;
  onExport?: (channel: ExportChannel, result: GenerateResult) => void;
}) {
  const colors = useColors();
  const toast = useToast();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const { blueprint } = result;
  const check = useMemo(() => checkBlueprint(blueprint), [blueprint]);
  const json = useMemo(() => JSON.stringify(blueprint, null, 2), [blueprint]);
  const truncated = json.length > MAX_DISPLAY_CHARS;
  const shown = truncated ? json.slice(0, MAX_DISPLAY_CHARS) : json;

  const errors = check.issues.filter((issue) => issue.level === "error").length;
  const warnings = check.issues.length - errors;
  const checkTone = errors > 0 ? colors.destructive : warnings > 0 ? "#FBBF24" : "#4ADE80";
  const checkIcon: keyof typeof Feather.glyphMap = errors > 0 ? "alert-circle" : warnings > 0 ? "alert-triangle" : "check-circle";
  const checkLabel =
    errors > 0
      ? `${errors} ${errors === 1 ? "problem" : "problems"} found`
      : warnings > 0
        ? `${warnings} ${warnings === 1 ? "suggestion" : "suggestions"}`
        : "Schema check passed";

  const isWeb = Platform.OS === "web";

  const handleDownload = async () => {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      const outcome = await deliverExportFile(toExportFile(blueprint));
      if (outcome === "downloaded") {
        toast.success("Blueprint downloaded", "Saved as a JSON file.");
      } else if (outcome === "shared") {
        toast.success("Blueprint shared");
      }
    } catch {
      toast.error("Couldn't export the blueprint", "Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    const copied = await copyText(`${JSON.stringify(blueprint, null, 2)}\n`);
    if (copied) {
      toast.success("Copied", "The blueprint JSON is on your clipboard.");
    } else {
      toast.error("Couldn't copy", "Use Download instead.");
    }
  };

  const handleExport = (channel: ExportChannel) => {
    if (onExport) {
      onExport(channel, result);
      return;
    }
    toast.info(
      "Coming soon",
      `Export to ${channel === "github" ? "GitHub" : "Bitbucket"} isn't available yet. Download the JSON for now.`,
    );
  };

  const stats: { label: string; value: number }[] = [
    { label: "Entities", value: check.stats.entities },
    { label: "Fields", value: check.stats.fields },
    { label: "Endpoints", value: check.stats.apis },
    { label: "Pages", value: check.stats.pages },
    { label: "Flows", value: check.stats.flows },
  ];

  return (
    <View style={styles.resultWrap}>
      <View style={[styles.resultCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text numberOfLines={2} style={[styles.appName, { color: colors.foreground }]}>
          {blueprint.app_name}
        </Text>

        <View style={styles.statsRow}>
          {stats.map((stat) => (
            <View key={stat.label} style={[styles.statChip, { backgroundColor: colors.background, borderColor: colors.border }]}>
              <Text style={[styles.statValue, { color: colors.foreground }]}>{stat.value}</Text>
              <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>{stat.label}</Text>
            </View>
          ))}
        </View>

        <Pressable
          accessibilityLabel={`${checkLabel}. ${detailsOpen ? "Hide" : "Show"} details`}
          accessibilityRole="button"
          accessibilityState={{ expanded: detailsOpen }}
          disabled={check.issues.length === 0}
          onPress={() => setDetailsOpen((current) => !current)}
          style={[styles.checkRow, { backgroundColor: colors.background, borderColor: colors.border }]}
        >
          <Feather name={checkIcon} size={18} color={checkTone} />
          <Text style={[styles.checkLabel, { color: colors.foreground }]}>{checkLabel}</Text>
          {check.issues.length > 0 ? (
            <Feather name={detailsOpen ? "chevron-up" : "chevron-down"} size={18} color={colors.mutedForeground} />
          ) : null}
        </Pressable>

        {detailsOpen ? (
          <View style={styles.issueList}>
            {check.issues.map((issue, index) => (
              <View key={`${index}-${issue.message}`} style={styles.issueRow}>
                <Feather
                  name={issue.level === "error" ? "alert-circle" : "alert-triangle"}
                  size={14}
                  color={issue.level === "error" ? colors.destructive : "#FBBF24"}
                  style={styles.issueIcon}
                />
                <Text style={[styles.issueText, { color: colors.mutedForeground }]}>{issue.message}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>

      <View style={[styles.jsonCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.jsonHeader}>
          <Text style={[styles.jsonLabel, { color: colors.mutedForeground }]}>BLUEPRINT.JSON</Text>
          <Text style={[styles.jsonLabel, { color: colors.mutedForeground }]}>{json.length.toLocaleString()} chars</Text>
        </View>
        <ScrollView nestedScrollEnabled style={styles.jsonScroll} showsVerticalScrollIndicator>
          <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator>
            <Text selectable style={[styles.jsonText, { color: colors.foreground, fontFamily: MONO }]}>
              {shown}
            </Text>
          </ScrollView>
        </ScrollView>
        {truncated ? (
          <Text style={[styles.truncatedNote, { color: colors.mutedForeground }]}>
            Showing the first {MAX_DISPLAY_CHARS.toLocaleString()} characters. Download for the full file.
          </Text>
        ) : null}
      </View>

      <View style={styles.actionRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy, disabled: busy }}
          disabled={busy}
          onPress={() => {
            void handleDownload();
          }}
          style={({ pressed }) => [
            styles.primaryButton,
            { backgroundColor: colors.primary, opacity: busy ? 0.6 : pressed ? 0.88 : 1 },
          ]}
        >
          <Feather name={isWeb ? "download" : "share"} size={18} color={colors.primaryForeground} />
          <Text style={[styles.primaryText, { color: colors.primaryForeground }]}>
            {isWeb ? "Download JSON" : "Share JSON"}
          </Text>
        </Pressable>
        {isWeb ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              void handleCopy();
            }}
            style={({ pressed }) => [
              styles.secondaryButton,
              { borderColor: colors.border, opacity: pressed ? 0.75 : 1 },
            ]}
          >
            <Feather name="copy" size={16} color={colors.foreground} />
            <Text style={[styles.secondaryText, { color: colors.foreground }]}>Copy</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.exportRow}>
        <ExportButton
          enabled={onExport !== undefined}
          icon="github"
          label="Export to GitHub"
          onPress={() => handleExport("github")}
        />
        <ExportButton
          enabled={onExport !== undefined}
          icon="git-branch"
          label="Export to Bitbucket"
          onPress={() => handleExport("bitbucket")}
        />
      </View>
    </View>
  );
}

function ExportButton({
  enabled,
  icon,
  label,
  onPress,
}: {
  enabled: boolean;
  icon: keyof typeof Feather.glyphMap;
  label: string;
  onPress: () => void;
}) {
  const colors = useColors();

  return (
    <Pressable
      accessibilityLabel={enabled ? label : `${label}, coming soon`}
      accessibilityRole="button"
      accessibilityState={{ disabled: !enabled }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.exportButton,
        { backgroundColor: colors.card, borderColor: colors.border, opacity: enabled ? (pressed ? 0.8 : 1) : 0.7 },
      ]}
    >
      <Feather name={icon} size={18} color={colors.foreground} />
      <Text numberOfLines={1} style={[styles.exportText, { color: colors.foreground }]}>
        {label}
      </Text>
      {!enabled ? (
        <View style={[styles.soonBadge, { borderColor: colors.border }]}>
          <Text style={[styles.soonText, { color: colors.mutedForeground }]}>SOON</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 14,
  },
  headerRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  eyebrow: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    letterSpacing: 2,
  },
  title: {
    fontFamily: "Inter_700Bold",
    fontSize: 28,
    letterSpacing: -0.5,
  },
  statusPill: {
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 7,
    height: 32,
    paddingHorizontal: 12,
  },
  statusDot: {
    borderRadius: 3,
    height: 6,
    width: 6,
  },
  statusText: {
    fontFamily: "Inter_700Bold",
    fontSize: 11,
    letterSpacing: 1.6,
  },
  stateCard: {
    alignItems: "center",
    borderRadius: 20,
    borderWidth: 1,
    gap: 10,
    padding: 28,
  },
  stateIcon: {
    alignItems: "center",
    borderRadius: 16,
    height: 52,
    justifyContent: "center",
    width: 52,
  },
  stateTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 18,
    textAlign: "center",
  },
  body: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 21,
    maxWidth: 360,
    textAlign: "center",
  },
  linkButton: {
    paddingVertical: 4,
  },
  link: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
  },
  resultWrap: {
    gap: 12,
  },
  resultCard: {
    borderRadius: 20,
    borderWidth: 1,
    gap: 14,
    padding: 18,
  },
  appName: {
    fontFamily: "Inter_700Bold",
    fontSize: 22,
    letterSpacing: -0.3,
  },
  statsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  statChip: {
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    minWidth: 72,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  statValue: {
    fontFamily: "Inter_700Bold",
    fontSize: 18,
  },
  statLabel: {
    fontFamily: "Inter_500Medium",
    fontSize: 11,
  },
  checkRow: {
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    gap: 10,
    minHeight: 46,
    paddingHorizontal: 14,
  },
  checkLabel: {
    flex: 1,
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
  },
  issueList: {
    gap: 8,
  },
  issueRow: {
    alignItems: "flex-start",
    flexDirection: "row",
    gap: 8,
  },
  issueIcon: {
    marginTop: 3,
  },
  issueText: {
    flex: 1,
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    lineHeight: 19,
  },
  jsonCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
  },
  jsonHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  jsonLabel: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    letterSpacing: 1.6,
  },
  jsonScroll: {
    maxHeight: 380,
  },
  jsonText: {
    fontSize: 12.5,
    lineHeight: 19,
  },
  truncatedNote: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    marginTop: 10,
  },
  actionRow: {
    flexDirection: "row",
    gap: 10,
  },
  primaryButton: {
    alignItems: "center",
    borderRadius: 16,
    flex: 1,
    flexDirection: "row",
    gap: 10,
    justifyContent: "center",
    minHeight: 54,
  },
  primaryText: {
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  secondaryButton: {
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    minHeight: 54,
    paddingHorizontal: 18,
  },
  secondaryText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
  },
  exportRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  exportButton: {
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    flex: 1,
    flexDirection: "row",
    gap: 10,
    justifyContent: "center",
    minHeight: 52,
    minWidth: 200,
    paddingHorizontal: 14,
  },
  exportText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
  },
  soonBadge: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  soonText: {
    fontFamily: "Inter_700Bold",
    fontSize: 9,
    letterSpacing: 1.2,
  },
});
