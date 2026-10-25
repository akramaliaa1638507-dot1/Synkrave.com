import { create } from "zustand";
import { DEFAULT_VOICE_LANGUAGE } from "@/lib/voice-languages";

/**
 * The language chosen for voice input, kept while the person moves between pages and while the
 * prompt box comes and goes (for example when another template is picked). In memory only: a page
 * reload starts again at the default, as in the Expo app. Reset on sign-out.
 */
interface VoiceState {
  language: string;
  setLanguage: (value: string) => void;
  reset: () => void;
}

export const useVoiceStore = create<VoiceState>()((set) => ({
  language: DEFAULT_VOICE_LANGUAGE,
  setLanguage: (value) => set({ language: value }),
  reset: () => set({ language: DEFAULT_VOICE_LANGUAGE }),
}));
