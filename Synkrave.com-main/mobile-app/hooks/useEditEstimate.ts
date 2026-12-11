import { useEffect, useState } from "react";
import { api, type EditEstimate } from "@/lib/api";

/** Wait this long after the last keystroke before asking. */
const PAUSE_MS = 700;

/**
 * The most the typed change could cost, asked for after a pause in typing. No AI on the server.
 * A failure is not shown: the preview step gives the real answer.
 * Same as the website (web-frontend/hooks/use-project-edit.ts, useEditEstimate).
 */
export function useEditEstimate(projectId: string | null, instruction: string, enabled: boolean): EditEstimate | null {
  const text = instruction.trim();
  const active = enabled && projectId !== null && text !== "";
  const [answer, setAnswer] = useState<{ key: string; estimate: EditEstimate } | null>(null);
  const key = `${projectId ?? ""}|${text}`;

  useEffect(() => {
    if (!active || projectId === null) {
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api.projects.estimateEdit(projectId, text, { signal: controller.signal }).then(
        (estimate) => {
          if (!controller.signal.aborted) {
            setAnswer({ key, estimate });
          }
        },
        () => {},
      );
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [active, projectId, text, key]);

  return active && answer !== null && answer.key === key ? answer.estimate : null;
}
