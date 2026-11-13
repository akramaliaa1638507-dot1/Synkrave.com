/**
 * Languages offered for voice input, ported from mobile-app/constants/voiceLanguage.ts. Voice input
 * uses the browser's built-in speech recognition, so which of these actually work depends on the
 * browser (and some send the audio to the browser maker's servers).
 */
export interface VoiceLanguage {
  label: string;
  /** BCP 47 tag passed to the speech recognizer. */
  value: string;
}

export const DEFAULT_VOICE_LANGUAGE = "en-US";

export const VOICE_LANGUAGES: readonly VoiceLanguage[] = [
  { label: "English (US)", value: "en-US" },
  { label: "English (UK)", value: "en-GB" },
  { label: "اردو (Urdu)", value: "ur-PK" },
  { label: "हिन्दी (Hindi)", value: "hi-IN" },
  { label: "Español (España)", value: "es-ES" },
  { label: "Español (México)", value: "es-MX" },
  { label: "Français", value: "fr-FR" },
  { label: "Deutsch", value: "de-DE" },
  { label: "العربية (Arabic)", value: "ar-SA" },
  { label: "中文 (简体)", value: "zh-CN" },
  { label: "中文 (繁體)", value: "zh-TW" },
  { label: "日本語 (Japanese)", value: "ja-JP" },
  { label: "한국어 (Korean)", value: "ko-KR" },
  { label: "Português (Brasil)", value: "pt-BR" },
  { label: "Italiano", value: "it-IT" },
  { label: "Русский (Russian)", value: "ru-RU" },
  { label: "Türkçe (Turkish)", value: "tr-TR" },
  { label: "Nederlands (Dutch)", value: "nl-NL" },
  { label: "Polski (Polish)", value: "pl-PL" },
  { label: "فارسی (Persian)", value: "fa-IR" },
  { label: "বাংলা (Bengali)", value: "bn-BD" },
];

export function voiceLanguageLabel(value: string): string {
  return VOICE_LANGUAGES.find((language) => language.value === value)?.label ?? value;
}
