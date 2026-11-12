import { create } from "zustand";
import type { HelperTurn } from "@/lib/api/helper";

/**
 * The helper chat's finished question and answer pairs, kept while the person moves between
 * pages (every page has its own AppShell, which would otherwise start a new chat). Held in memory
 * only: nothing is written to the browser's storage, and a full page reload or a new tab starts
 * a new chat, as in the Expo app.
 *
 * The turns belong to one account (ownerId). They are cleared on sign-out (resetClientStores),
 * and the screens also ignore turns whose owner is not the signed-in person, so an answer that
 * arrives after someone signs out can never show for the next person.
 */
interface HelperChatState {
  ownerId: string | null;
  turns: HelperTurn[];
  addExchange: (userId: string, question: string, reply: string) => void;
  reset: () => void;
}

/** One shared empty list, so a selector that returns "no turns" returns the same value every time. */
export const NO_TURNS: HelperTurn[] = [];

export const useHelperChatStore = create<HelperChatState>()((set) => ({
  ownerId: null,
  turns: NO_TURNS,
  addExchange: (userId, question, reply) =>
    set((state) => ({
      ownerId: userId,
      turns: [
        ...(state.ownerId === userId ? state.turns : []),
        { role: "user", content: question },
        { role: "assistant", content: reply },
      ],
    })),
  reset: () => set({ ownerId: null, turns: NO_TURNS }),
}));
