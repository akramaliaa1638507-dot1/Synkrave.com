import { Feather } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { FadeScroll } from "@/components/ui/FadeScroll";
import { useToast } from "@/components/ui/Toast";
import { DEFAULT_VOICE_LANGUAGE, VOICE_LANGUAGES } from "@/constants/voiceLanguage";
import { useColors } from "@/hooks/useColors";
import { CATEGORY_COPY, LEGACY_COPY } from "@/constants/categoryCopy";
import type { BlueprintKind, Template } from "@/lib/api";

/**
 * The prompt area.
 *
 * What is shown depends on the selected template and the account's entitlement:
 * - A fixed template (for example Simple Grocery Store) shows a summary card. There is no text box,
 *   because the server uses its own prompt for these templates and would ignore anything typed here.
 *   If the account can't use freeform/custom prompts, a small upsell note appears here too.
 * - The custom (freeform) template, when the account IS entitled to it, shows a 1,000-character text
 *   box with example chips and, in browsers that support it, voice input with a language picker.
 * - The custom (freeform) template, when the account is NOT entitled (canUseFreeform is false),
 *   shows a locked upsell card instead of a live text box — never an editable box that can only
 *   fail with a 403 on submit.
 *
 * This component only draws and reports. Starting a run, cancelling it and the plan rules
 * belong to the parent and the server. `canUseFreeform` must reflect the account's actual
 * server-computed entitlement (Template.locked on the custom template) — not merely whether a
 * freeform template happens to be the one currently selected.
 */

/** Must equal MAX_CUSTOM_PROMPT_CHARS in backend/src/config/template-types.ts. The server enforces it. */
export const MAX_PROMPT_CHARS = 1000;

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (Platform.OS !== "web") {
    return null;
  }
  const scope = globalThis as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

export interface PromptWorkbenchProps {
  template: Template | null;
  /** The blueprint category being worked in. Null talking to an older server: original wording is used. */
  category?: BlueprintKind | null;
  templatesStatus: "loading" | "ready" | "error";
  templatesError: string | null;
  onRetryTemplates: () => void;
  prompt: string;
  onChangePrompt: (value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
  isGenerating: boolean;
  /** True when the account's tier actually allows the custom, free-text template. */
  canUseFreeform: boolean;
  onUpgradePress?: () => void;
  /** When set, the template card shows a "Change" button. */
  onChangeTemplate?: () => void;
  /** Buttons drawn in the box's footer, next to the counter (camera and gallery). */
  footerSlot?: ReactNode;
  /** Drawn right under the box: attached pictures and the "Looks like X" line. */
  belowBoxSlot?: ReactNode;
  /** Replaces the label of the Generate button while something else is busy (for example reading photos). */
  busyLabel?: string;
  /** Keeps Generate tappable while the prompt is empty, so the parent can say what is missing. */
  allowEmptySubmit?: boolean;
  /** Replaces "Generate Blueprint" (Mode A testers). */
  submitLabel?: string;
  /** Hides Cancel while the busy work cannot be cancelled. */
  hideCancel?: boolean;
  /** A second, quieter "Generate Blueprint" button under the main one (Mode A testers). */
  onSecondarySubmit?: () => void;
}

export function PromptWorkbench({
  template,
  category = null,
  templatesStatus,
  templatesError,
  onRetryTemplates,
  prompt,
  onChangePrompt,
  onSubmit,
  onCancel,
  isGenerating,
  canUseFreeform,
  onUpgradePress,
  onChangeTemplate,
  footerSlot,
  belowBoxSlot,
  busyLabel,
  allowEmptySubmit = false,
  submitLabel,
  hideCancel = false,
  onSecondarySubmit,
}: PromptWorkbenchProps) {
  const colors = useColors();
  const toast = useToast();

  const [voiceSupported] = useState(() => getRecognitionConstructor() !== null);
  const [listening, setListening] = useState(false);
  const [voiceLanguage, setVoiceLanguage] = useState(DEFAULT_VOICE_LANGUAGE);
  const [languageOpen, setLanguageOpen] = useState(false);
  const [languageQuery, setLanguageQuery] = useState("");

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  // True while a stop was asked for by the person (or by the app). The browser often reports that as
  // an "error", which must not show a message, because nothing went wrong.
  const stoppedByUserRef = useRef(false);
  const promptRef = useRef(prompt);
  promptRef.current = prompt;

  const copy = category === null ? LEGACY_COPY : CATEGORY_COPY[category];
  const isFreeform = template?.promptMode === "freeform";
  // A freeform template only accepts a submission when the account is actually entitled to it
  // (canUseFreeform) — otherwise the box below isn't even shown, and submitting must not be
  // possible via any other path (e.g. pressing Enter in a hidden field).
  const canSubmit =
    template !== null &&
    !isGenerating &&
    (!isFreeform ? true : canUseFreeform && (allowEmptySubmit || prompt.trim() !== ""));

  const languageLabel = VOICE_LANGUAGES.find((language) => language.value === voiceLanguage)?.label ?? voiceLanguage;
  const visibleLanguages = useMemo(() => {
    const query = languageQuery.trim().toLowerCase();
    if (query === "") {
      return VOICE_LANGUAGES;
    }
    return VOICE_LANGUAGES.filter(
      (language) => language.label.toLowerCase().includes(query) || language.value.toLowerCase().includes(query),
    );
  }, [languageQuery]);

  const stopListening = () => {
    stoppedByUserRef.current = true;
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setListening(false);
  };

  useEffect(() => () => recognitionRef.current?.stop(), []);

  useEffect(() => {
    if (isGenerating && recognitionRef.current !== null) {
      stoppedByUserRef.current = true;
      recognitionRef.current.stop();
      recognitionRef.current = null;
      setListening(false);
    }
  }, [isGenerating]);

  const toggleVoice = () => {
    if (listening) {
      stopListening();
      return;
    }

    const Recognition = getRecognitionConstructor();
    if (Recognition === null) {
      return;
    }

    const recognition = new Recognition();
    recognition.lang = voiceLanguage;
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript?.trim() ?? "";
      if (transcript === "") {
        return;
      }
      const combined = [promptRef.current.trim(), transcript].filter((part) => part !== "").join(" ");
      onChangePrompt(combined.slice(0, MAX_PROMPT_CHARS));
    };
    recognition.onerror = (event) => {
      recognitionRef.current = null;
      setListening(false);
      // Stopping on purpose is not an error, so say nothing.
      if (stoppedByUserRef.current) {
        return;
      }
      const reason = event?.error;
      if (reason === "aborted") {
        return;
      }
      if (reason === "no-speech") {
        toast.info("Didn't catch that", "Tap the microphone and try speaking again.");
        return;
      }
      if (reason === "not-allowed" || reason === "service-not-allowed") {
        toast.error("Microphone is blocked", "Allow microphone access in your browser settings, or type your request instead.");
        return;
      }
      if (reason === "audio-capture") {
        toast.error("No microphone found", "Connect a microphone, or type your request instead.");
        return;
      }
      if (reason === "network") {
        toast.error("Voice input needs internet", "Check your connection, or type your request instead.");
        return;
      }
      toast.info("Voice input stopped", "You can type your request instead.");
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      setListening(false);
    };

    recognitionRef.current = recognition;
    stoppedByUserRef.current = false;
    setListening(true);
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setListening(false);
      toast.info("Voice input isn't available", "You can type your request instead.");
    }
  };

  const chooseLanguage = (value: string) => {
    setVoiceLanguage(value);
    setLanguageOpen(false);
    setLanguageQuery("");
    if (listening) {
      stopListening();
    }
  };

  return (
    <View style={styles.wrap}>
      <Text style={[styles.eyebrow, { color: colors.primary }]}>PROMPT TO BLUEPRINT</Text>
      <Text accessibilityRole="header" style={styles.headline}>
        <Text style={{ color: colors.foreground }}>Turn ideas{"\n"}</Text>
        <Text style={{ color: colors.primary }}>into blueprints.</Text>
      </Text>
      <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
        {isFreeform ? copy.subtitle : "Pick a template and generate a blueprint you can export."}
      </Text>

      {templatesStatus === "loading" ? (
        <View style={[styles.card, styles.centerRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <ActivityIndicator color={colors.primary} />
          <Text style={[styles.mutedText, { color: colors.mutedForeground }]}>Loading your templates</Text>
        </View>
      ) : null}

      {templatesStatus === "error" ? (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.centerRow}>
            <Feather name="alert-circle" size={18} color={colors.destructive} />
            <Text style={[styles.mutedText, { color: colors.foreground, flex: 1 }]}>
              {templatesError ?? "Couldn't load your templates."}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={onRetryTemplates}
            style={({ pressed }) => [styles.secondaryButton, { borderColor: colors.border, opacity: pressed ? 0.75 : 1 }]}
          >
            <Feather name="refresh-cw" size={15} color={colors.primary} />
            <Text style={[styles.secondaryText, { color: colors.primary }]}>Try again</Text>
          </Pressable>
        </View>
      ) : null}

      {templatesStatus === "ready" && template !== null && !isFreeform ? (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.templateTop}>
            <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>SELECTED TEMPLATE</Text>
            {onChangeTemplate ? (
              <Pressable accessibilityRole="button" hitSlop={8} onPress={onChangeTemplate}>
                <Text style={[styles.linkText, { color: colors.primary }]}>Change</Text>
              </Pressable>
            ) : null}
          </View>
          <View style={styles.templateHead}>
            <View style={[styles.templateIcon, { backgroundColor: colors.accent }]}>
              <Feather name={template.icon as keyof typeof Feather.glyphMap} size={20} color={colors.primary} />
            </View>
            <View style={styles.templateText}>
              <Text style={[styles.templateTitle, { color: colors.foreground }]}>{template.title}</Text>
              <Text style={[styles.mutedText, { color: colors.mutedForeground }]}>{template.summary}</Text>
            </View>
          </View>
          <View style={styles.tagRow}>
            {template.tags.map((tag) => (
              <View key={tag} style={[styles.tag, { borderColor: colors.border }]}>
                <Text style={[styles.tagText, { color: colors.mutedForeground }]}>{tag}</Text>
              </View>
            ))}
          </View>
          {!canUseFreeform ? (
            <View style={[styles.upsell, { borderColor: colors.border, backgroundColor: colors.background }]}>
              <Feather name="lock" size={15} color={colors.mutedForeground} />
              <Text style={[styles.upsellText, { color: colors.mutedForeground }]}>
                Custom prompts and every other template unlock on Starter and above.
              </Text>
              {onUpgradePress ? (
                <Pressable accessibilityRole="button" hitSlop={8} onPress={onUpgradePress}>
                  <Text style={[styles.linkText, { color: colors.primary }]}>See plans</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {templatesStatus === "ready" && isFreeform && !canUseFreeform ? (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.templateTop}>
            <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>CUSTOM BLUEPRINT</Text>
          </View>
          <View style={[styles.upsell, { borderColor: colors.border, backgroundColor: colors.background }]}>
            <Feather name="lock" size={15} color={colors.mutedForeground} />
            <Text style={[styles.upsellText, { color: colors.mutedForeground }]}>
              Describing your own system in plain language unlocks on Starter and above. Pick a starter
              template below, or upgrade to write your own prompt.
            </Text>
            {onUpgradePress ? (
              <Pressable accessibilityRole="button" hitSlop={8} onPress={onUpgradePress}>
                <Text style={[styles.linkText, { color: colors.primary }]}>See plans</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      {templatesStatus === "ready" && isFreeform && canUseFreeform ? (
        <>
          <View style={[styles.promptBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <TextInput
              accessibilityLabel={copy.placeholder.replace(/\.+$/, "")}
              editable={!isGenerating}
              maxLength={MAX_PROMPT_CHARS}
              multiline
              onChangeText={onChangePrompt}
              placeholder={copy.placeholder}
              placeholderTextColor={colors.mutedForeground}
              style={[styles.promptInput, { color: colors.foreground }]}
              textAlignVertical="top"
              value={prompt}
            />
            <View style={styles.promptFooter}>
              <View style={styles.footerLeft}>
                <Text
                  style={[
                    styles.counter,
                    { color: prompt.length >= MAX_PROMPT_CHARS ? colors.destructive : colors.mutedForeground },
                  ]}
                >
                  {prompt.length}/{MAX_PROMPT_CHARS}
                </Text>
                {listening ? (
                  <Text accessibilityLiveRegion="polite" style={[styles.listeningText, { color: colors.primary }]}>
                    Listening... tap to stop
                  </Text>
                ) : null}
              </View>
              <View style={styles.footerRight}>
                {footerSlot}
                {voiceSupported ? (
                  <Pressable
                    accessibilityLabel={listening ? "Stop voice input" : "Start voice input"}
                    accessibilityRole="button"
                    accessibilityState={{ selected: listening, disabled: isGenerating }}
                    disabled={isGenerating}
                    onPress={toggleVoice}
                    style={({ pressed }) => [
                      styles.micButton,
                      { backgroundColor: listening ? colors.primary : colors.accent, opacity: pressed ? 0.8 : 1 },
                    ]}
                  >
                    <Feather
                      name={listening ? "square" : "mic"}
                      size={18}
                      color={listening ? colors.primaryForeground : colors.foreground}
                    />
                  </Pressable>
                ) : null}
              </View>
            </View>
          </View>

          {belowBoxSlot}

          {voiceSupported ? (
            <View style={styles.voiceRow}>
              <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>VOICE</Text>
              <Pressable
                accessibilityLabel={`Voice language: ${languageLabel}`}
                accessibilityRole="button"
                onPress={() => setLanguageOpen(true)}
                style={({ pressed }) => [
                  styles.languageButton,
                  { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.8 : 1 },
                ]}
              >
                <Feather name="globe" size={16} color={colors.primary} />
                <Text numberOfLines={1} style={[styles.languageText, { color: colors.foreground }]}>
                  {languageLabel}
                </Text>
                <Feather name="chevron-down" size={16} color={colors.mutedForeground} />
              </Pressable>
            </View>
          ) : null}

          <View style={styles.examplesRow}>
            <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>TRY</Text>
            <FadeScroll fadeColor={colors.card} style={styles.examplesScroll} contentContainerStyle={styles.examples}>
              {copy.examples.map((example) => (
                <Pressable
                  key={example}
                  accessibilityRole="button"
                  disabled={isGenerating}
                  onPress={() => onChangePrompt(example)}
                  style={({ pressed }) => [
                    styles.exampleChip,
                    { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.75 : 1 },
                  ]}
                >
                  <Text style={[styles.exampleText, { color: colors.foreground }]}>{example}</Text>
                </Pressable>
              ))}
            </FadeScroll>
          </View>
        </>
      ) : null}

      <Pressable
        accessibilityLabel={submitLabel ?? "Generate blueprint"}
        accessibilityRole="button"
        accessibilityState={{ busy: isGenerating, disabled: !canSubmit }}
        disabled={!canSubmit}
        onPress={onSubmit}
        style={({ pressed }) => [
          styles.generateButton,
          { backgroundColor: colors.primary, opacity: !canSubmit && !isGenerating ? 0.45 : pressed ? 0.88 : 1 },
        ]}
      >
        {isGenerating ? (
          <>
            <ActivityIndicator color={colors.primaryForeground} />
            <Text style={[styles.generateText, { color: colors.primaryForeground }]}>
              {busyLabel ?? "Designing your blueprint"}
            </Text>
          </>
        ) : (
          <>
            <Text style={[styles.generateText, { color: colors.primaryForeground }]}>{submitLabel ?? "Blueprint Only"}</Text>
            <Feather name="arrow-up-right" size={20} color={colors.primaryForeground} />
          </>
        )}
      </Pressable>

      {onSecondarySubmit !== undefined ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Generate blueprint"
          disabled={!canSubmit}
          onPress={onSecondarySubmit}
          style={{ borderWidth: 1, borderColor: colors.border, borderRadius: colors.radius, minHeight: 48, alignItems: "center", justifyContent: "center", opacity: canSubmit ? 1 : 0.45 }}
        >
          <Text style={{ color: colors.foreground, fontWeight: "600", fontSize: 15 }}>Blueprint Only</Text>
          <Text style={{ color: colors.foreground, fontWeight: "600", fontSize: 15 }}>Generate Blueprint</Text>
        </Pressable>
      ) : null}

      {isGenerating && !hideCancel ? (
        <Pressable
          accessibilityRole="button"
          onPress={onCancel}
          style={({ pressed }) => [styles.cancelButton, { opacity: pressed ? 0.7 : 1 }]}
        >
          <Text style={[styles.linkText, { color: colors.mutedForeground }]}>Cancel</Text>
        </Pressable>
      ) : null}

      <Modal
        animationType="slide"
        onRequestClose={() => setLanguageOpen(false)}
        transparent
        visible={languageOpen}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.foreground }]}>Voice language</Text>
              <Pressable
                accessibilityLabel="Close language picker"
                accessibilityRole="button"
                hitSlop={10}
                onPress={() => setLanguageOpen(false)}
              >
                <Feather name="x" size={20} color={colors.mutedForeground} />
              </Pressable>
            </View>
            <View style={[styles.searchBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
              <Feather name="search" size={16} color={colors.mutedForeground} />
              <TextInput
                accessibilityLabel="Search languages"
                autoCapitalize="none"
                autoCorrect={false}
                onChangeText={setLanguageQuery}
                placeholder="Search languages"
                placeholderTextColor={colors.mutedForeground}
                style={[styles.searchInput, { color: colors.foreground }]}
                value={languageQuery}
              />
            </View>
            <FlatList
              data={visibleLanguages}
              keyExtractor={(item) => item.value}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <Text style={[styles.mutedText, { color: colors.mutedForeground, padding: 16 }]}>
                  No language matches your search.
                </Text>
              }
              renderItem={({ item }) => (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => chooseLanguage(item.value)}
                  style={({ pressed }) => [styles.languageRow, { backgroundColor: pressed ? colors.accent : "transparent" }]}
                >
                  <Text style={[styles.languageRowText, { color: colors.foreground }]}>{item.label}</Text>
                  {item.value === voiceLanguage ? <Feather name="check" size={16} color={colors.primary} /> : null}
                </Pressable>
              )}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 14,
  },
  eyebrow: {
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    letterSpacing: 2.4,
  },
  headline: {
    fontFamily: "Inter_700Bold",
    fontSize: 42,
    letterSpacing: -1,
    lineHeight: 46,
  },
  subtitle: {
    fontFamily: "Inter_400Regular",
    fontSize: 16,
    lineHeight: 24,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    gap: 14,
    padding: 18,
  },
  centerRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
  },
  mutedText: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
  },
  cardLabel: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    letterSpacing: 1.8,
  },
  linkText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
  },
  templateTop: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  templateHead: {
    alignItems: "center",
    flexDirection: "row",
    gap: 14,
  },
  templateIcon: {
    alignItems: "center",
    borderRadius: 14,
    height: 48,
    justifyContent: "center",
    width: 48,
  },
  templateText: {
    flex: 1,
    gap: 2,
  },
  templateTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 18,
  },
  tagRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  tag: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  tagText: {
    fontFamily: "Inter_500Medium",
    fontSize: 12,
  },
  upsell: {
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    padding: 12,
  },
  upsellText: {
    flex: 1,
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    lineHeight: 18,
    minWidth: 180,
  },
  secondaryButton: {
    alignItems: "center",
    alignSelf: "flex-start",
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  secondaryText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
  },
  promptBox: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
  },
  promptInput: {
    fontFamily: "Inter_400Regular",
    fontSize: 18,
    lineHeight: 26,
    minHeight: 130,
    padding: 0,
    // Browsers draw their own white focus outline on text fields; the card around it already
    // gives the box its shape, so the outline is switched off on web.
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null),
  },
  promptFooter: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 10,
  },
  footerRight: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
  },
  footerLeft: {
    alignItems: "center",
    flexDirection: "row",
    flexShrink: 1,
    gap: 12,
  },
  counter: {
    fontFamily: "Inter_500Medium",
    fontSize: 13,
  },
  listeningText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
  },
  micButton: {
    alignItems: "center",
    borderRadius: 16,
    height: 52,
    justifyContent: "center",
    width: 52,
  },
  voiceRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
  },
  languageButton: {
    alignItems: "center",
    borderRadius: 26,
    borderWidth: 1,
    flex: 1,
    flexDirection: "row",
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 16,
  },
  languageText: {
    flex: 1,
    fontFamily: "Inter_500Medium",
    fontSize: 15,
  },
  examplesRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
  },
  examplesScroll: {
    flex: 1,
    minWidth: 0,
  },
  examples: {
    gap: 10,
    paddingRight: 8,
  },
  exampleChip: {
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  exampleText: {
    fontFamily: "Inter_500Medium",
    fontSize: 14,
  },
  generateButton: {
    alignItems: "center",
    borderRadius: 20,
    flexDirection: "row",
    gap: 10,
    justifyContent: "center",
    marginTop: 4,
    minHeight: 60,
  },
  generateText: {
    fontFamily: "Inter_700Bold",
    fontSize: 18,
  },
  cancelButton: {
    alignItems: "center",
    paddingVertical: 4,
  },
  modalOverlay: {
    backgroundColor: "rgba(0,0,0,0.6)",
    flex: 1,
    justifyContent: "flex-end",
  },
  modalCard: {
    alignSelf: "center",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    maxHeight: "80%",
    maxWidth: 520,
    paddingBottom: 12,
    width: "100%",
  },
  modalHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    padding: 18,
  },
  modalTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 18,
  },
  searchBox: {
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    gap: 10,
    marginBottom: 8,
    marginHorizontal: 16,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    fontFamily: "Inter_400Regular",
    fontSize: 16,
    minHeight: 46,
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null),
  },
  languageRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 48,
    paddingHorizontal: 20,
  },
  languageRowText: {
    fontFamily: "Inter_500Medium",
    fontSize: 15,
  },
});
