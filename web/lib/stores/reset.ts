import { useHelperChatStore } from "@/lib/stores/helper-chat-store";
import { useVoiceStore } from "@/lib/stores/voice-store";

/**
 * Forgets everything the browser side kept for the previous person. Called when someone signs out
 * (log out, log out everywhere, account deleted). A new store in lib/stores must be added here.
 */
export function resetClientStores(): void {
  useHelperChatStore.getState().reset();
  useVoiceStore.getState().reset();
}
