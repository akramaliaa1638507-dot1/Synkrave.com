"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/**
 * Voice input with the browser's own speech recognition, ported from the logic in
 * mobile-app/components/promptWorkbench.tsx. One short phrase per tap (continuous = false), final
 * results only. The text is handed to onTranscript; the caller decides how to add it to the box.
 *
 * `supported` is false on the server and on browsers without the API (Firefox), so the page
 * renders the same on both and the mic appears after hydration. `disabled` stops a running
 * session (used while a blueprint is being generated).
 *
 * Stopping on purpose is not an error: browsers report it as one, so each session remembers that
 * it was stopped and stays quiet. A late result after Stop is still used, because Stop (unlike
 * abort) delivers what was already heard.
 */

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

interface Session {
  recognition: SpeechRecognitionLike;
  stopped: boolean;
}

function getRecognitionConstructor(): SpeechRecognitionConstructor | null {
  const scope = globalThis as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

const subscribeNothing = () => () => {};

function useVoiceSupported(): boolean {
  return useSyncExternalStore(
    subscribeNothing,
    () => getRecognitionConstructor() !== null,
    () => false,
  );
}

/** A sentence for each way recognition can fail. Null means say nothing. */
function problemText(reason: string | undefined): string | null {
  if (reason === "aborted") return null;
  if (reason === "no-speech") return "Didn't catch that. Tap the microphone and try speaking again.";
  if (reason === "not-allowed" || reason === "service-not-allowed") {
    return "Microphone is blocked. Allow microphone access in your browser settings, or type your request instead.";
  }
  if (reason === "audio-capture") return "No microphone found. Connect a microphone, or type your request instead.";
  if (reason === "network") return "Voice input needs internet. Check your connection, or type your request instead.";
  return "Voice input stopped. You can type your request instead.";
}

export function useVoiceInput({
  language,
  disabled,
  onTranscript,
}: {
  language: string;
  disabled: boolean;
  onTranscript: (text: string) => void;
}) {
  const supported = useVoiceSupported();
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const onTranscriptRef = useRef(onTranscript);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  });

  const stop = useCallback(() => {
    const session = sessionRef.current;
    if (session === null) return;
    session.stopped = true;
    sessionRef.current = null;
    session.recognition.stop();
    setListening(false);
  }, []);

  // Generation started: stop listening. The session's own onend clears the "listening" state.
  useEffect(() => {
    if (!disabled) return;
    const session = sessionRef.current;
    if (session !== null) {
      session.stopped = true;
      session.recognition.stop();
    }
  }, [disabled]);

  // Leaving the screen: let go of the microphone.
  useEffect(() => {
    return () => {
      const session = sessionRef.current;
      if (session !== null) {
        session.stopped = true;
        session.recognition.stop();
      }
    };
  }, []);

  const toggle = useCallback(() => {
    if (sessionRef.current !== null) {
      stop();
      return;
    }
    const Recognition = getRecognitionConstructor();
    if (Recognition === null) return;

    setProblem(null);
    const recognition = new Recognition();
    recognition.lang = language;
    recognition.continuous = false;
    recognition.interimResults = false;
    const session: Session = { recognition, stopped: false };

    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript?.trim() ?? "";
      if (transcript !== "") onTranscriptRef.current(transcript);
    };
    recognition.onerror = (event) => {
      if (sessionRef.current === session) {
        sessionRef.current = null;
        setListening(false);
      }
      if (session.stopped) return;
      setProblem(problemText(event?.error));
    };
    recognition.onend = () => {
      if (sessionRef.current === session) {
        sessionRef.current = null;
        setListening(false);
      }
    };

    sessionRef.current = session;
    setListening(true);
    try {
      recognition.start();
    } catch {
      sessionRef.current = null;
      setListening(false);
      setProblem("Voice input isn't available. You can type your request instead.");
    }
  }, [language, stop]);

  return { supported, listening, problem, toggle, stop };
}
