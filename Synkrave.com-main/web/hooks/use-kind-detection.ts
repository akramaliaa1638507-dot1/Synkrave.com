"use client";

import { useEffect, useState } from "react";
import { MIN_DETECT_CHARS, detectKindRequest } from "@/lib/api/detect-kind";
import type { BlueprintKind } from "@/lib/api/templates";

/** Wait this long after the last keystroke before asking, so typing does not send a request per letter. */
const DEBOUNCE_MS = 700;

interface Answer {
  forText: string;
  kind: BlueprintKind | null;
}

export interface KindDetection {
  /** The prompt is long enough to be worth asking about. */
  active: boolean;
  /** The answer below belongs to the text that is in the box right now. */
  settled: boolean;
  /** What the server thinks it is. null when it is not sure, or while settled is false. */
  kind: BlueprintKind | null;
}

/**
 * Asks the server what the prompt looks like, a moment after the person stops typing. Free and
 * without AI. A failed request counts as "not sure". Nothing here sets state while rendering or
 * directly inside the effect: the answer arrives from the request.
 */
export function useKindDetection(prompt: string, enabled: boolean): KindDetection {
  const text = prompt.trim();
  const active = enabled && text.length >= MIN_DETECT_CHARS;
  const [answer, setAnswer] = useState<Answer | null>(null);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      detectKindRequest(text, controller.signal).then(
        (kind) => {
          if (!controller.signal.aborted) setAnswer({ forText: text, kind });
        },
        () => {
          if (!controller.signal.aborted) setAnswer({ forText: text, kind: null });
        },
      );
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [active, text]);

  const settled = active && answer !== null && answer.forText === text;
  return { active, settled, kind: settled && answer !== null ? answer.kind : null };
}
