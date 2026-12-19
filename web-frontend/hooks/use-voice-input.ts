"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/**
 * Voice input with the browser's own speech recognition, ported from the logic in
 * mobile-app/components/promptWorkbench.tsx. One short phrase per tap (continuous = false). The text
 * is handed to onTranscript once, when the session ends; the caller decides how to add it to the box.
 *
 * Android Chrome often ends a session without ever marking a result "final", so interim results are
 * kept and the last one is used. (Asking for final results only gave an empty box there.)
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
  // Progress events, only listened to when the page is opened with ?voicedebug.
  onstart?: (() => void) | null;
  onaudiostart?: (() => void) | null;
  onsoundstart?: (() => void) | null;
  onspeechstart?: (() => void) | null;
  onspeechend?: (() => void) | null;
  onsoundend?: (() => void) | null;
  onaudioend?: (() => void) | null;
  onnomatch?: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

interface Session {
  recognition: SpeechRecognitionLike;
  stopped: boolean;
  /** The latest text heard, final or not. It is handed over once, when the session ends. */
  heard: string;
  /** True once the phone started capturing sound. Never true means its speech service cut in before that. */
  audio: boolean;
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
  if (reason === "not-allowed") {
    return "Microphone is blocked. Allow microphone access in your browser settings, or type your request instead.";
  }
  // The microphone works (other languages run), so this is the phone's speech service, not a blocked mic.
  if (reason === "service-not-allowed" || reason === "language-not-supported") {
    return "Voice input isn't available for this language on this device. Choose another language, or type your request instead.";
  }
  if (reason === "audio-capture") return "No microphone found. Connect a microphone, or type your request instead.";
  if (reason === "network") return "Voice input needs internet. Check your connection, or type your request instead.";
  return `Voice input stopped${reason === undefined || reason === "" ? "" : ` (${reason})`}. You can type your request instead.`;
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
  // A short event log for finding why voice fails on one phone. Only filled with ?voicedebug in the address.
  const [debug, setDebug] = useState<string[]>([]);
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
    const debugOn = new URLSearchParams(window.location.search).has("voicedebug");
    const began = Date.now();
    const note = (text: string) => {
      if (debugOn) setDebug((old) => [...old.slice(-14), `${((Date.now() - began) / 1000).toFixed(1)}s ${text}`]);
    };
    if (debugOn) setDebug([`lang ${language}`]);
    const recognition = new Recognition();
    recognition.lang = language;
    recognition.continuous = false;
    recognition.interimResults = true;
    const session: Session = { recognition, stopped: false, heard: "", audio: false };
    recognition.onaudiostart = () => {
      session.audio = true;
      note("audiostart");
    };

    if (debugOn) {
      recognition.onstart = () => note("start");
      recognition.onsoundstart = () => note("soundstart");
      recognition.onspeechstart = () => note("speechstart");
      recognition.onspeechend = () => note("speechend");
      recognition.onsoundend = () => note("soundend");
      recognition.onaudioend = () => note("audioend");
      recognition.onnomatch = () => note("nomatch");
    }
    recognition.onresult = (event) => {
      // One tap is one phrase, so the newest result is the whole phrase so far.
      const newest = event.results[event.results.length - 1];
      const transcript = newest?.[0]?.transcript?.trim() ?? "";
      note(`result "${transcript.slice(0, 40)}"`);
      if (transcript !== "") session.heard = transcript;
    };
    recognition.onerror = (event) => {
      note(`error ${event?.error ?? "?"}`);
      if (sessionRef.current === session) {
        sessionRef.current = null;
        setListening(false);
      }
      if (session.stopped) return;
      if (event?.error === "aborted" && !session.audio) {
        // Not the person's doing and no sound was ever captured: the phone's speech service gave up.
        setProblem(
          "Your phone's speech service stopped before it heard anything. Check that the Google app is allowed to use the microphone, or type your request instead.",
        );
        return;
      }
      setProblem(problemText(event?.error));
    };
    recognition.onend = () => {
      note("end");
      if (sessionRef.current === session) {
        sessionRef.current = null;
        setListening(false);
      }
      // Hand over what was heard, once. A late result after Stop still counts.
      if (session.heard !== "") {
        const text = session.heard;
        session.heard = "";
        onTranscriptRef.current(text);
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

  return { supported, listening, problem, debug, toggle, stop };
}
