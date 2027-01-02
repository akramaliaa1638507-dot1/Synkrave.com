"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ApiError } from "@/lib/api/client";
import { transcribeAudio } from "@/lib/api/voice";

/**
 * Voice input with the browser's own speech recognition, ported from the logic in
 * mobile-app/components/promptWorkbench.tsx. One short phrase per tap (continuous = false). The text
 * is handed to onTranscript once, when the session ends; the caller decides how to add it to the box.
 *
 * Android Chrome often ends a session without ever marking a result "final", so interim results are
 * kept and the last one is used. (Asking for final results only gave an empty box there.)
 *
 * When the phone's own speech service does not work (Android Chrome often cancels it before any sound is
 * captured), the clip is recorded in the page and sent to the server to be turned into text. The page
 * remembers this choice on that phone. Needs OPENAI_API_KEY on the server; without it the person is told
 * voice typing is not available.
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
  /** Who set `stopped`: tap, disabled or unmount. Only used for the ?voicedebug log. */
  stoppedBy: string;
}

function getRecognitionConstructor(): SpeechRecognitionConstructor | null {
  const scope = globalThis as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

/** Changes with every edit of this file. Shown in the ?voicedebug log, so a phone can prove which JavaScript it runs. */
const VOICE_BUILD = "voice-2027-01-02-a";
const COMMIT = (process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ?? "none").slice(0, 7);

const SERVER_VOICE_KEY = "synkrave-voice-server";
const MAX_RECORD_MS = 30_000;
/** Set once the server says voice typing is off, so this page does not send the person back to it. */
let serverVoiceOff = false;

interface Recording {
  recorder: MediaRecorder;
  /** True when the recording was thrown away on purpose (screen left, generation started). */
  cancelled: boolean;
}

function canRecord(): boolean {
  return typeof MediaRecorder !== "undefined" && typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia !== undefined;
}

function prefersServer(): boolean {
  try {
    return globalThis.localStorage.getItem(SERVER_VOICE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Used when the server says voice typing is off: do not stay stuck on a path that cannot work. */
function forgetServer() {
  try {
    globalThis.localStorage.removeItem(SERVER_VOICE_KEY);
  } catch {
    // Private mode: nothing was remembered anyway.
  }
}

function rememberServer() {
  try {
    globalThis.localStorage.setItem(SERVER_VOICE_KEY, "1");
  } catch {
    // Private mode: the choice is simply not remembered.
  }
}

function pickMimeType(): string | undefined {
  return ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find((type) => MediaRecorder.isTypeSupported(type));
}

/** First lines of the ?voicedebug log: code version and what this browser can do. */
function debugHeader(language: string): string[] {
  return [
    `build ${VOICE_BUILD} commit ${COMMIT}`,
    `lang ${language}`,
    `recognition ${getRecognitionConstructor() !== null} canRecord ${canRecord()} preferServer ${prefersServer()} secure ${window.isSecureContext}`,
  ];
}

const MIC_BLOCKED = "Microphone is blocked. Allow microphone access in your browser settings, or type your request instead.";

const subscribeNothing = () => () => {};

function useVoiceSupported(): boolean {
  return useSyncExternalStore(
    subscribeNothing,
    () => getRecognitionConstructor() !== null || canRecord(),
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
  const [transcribing, setTranscribing] = useState(false);
  const sessionRef = useRef<Session | null>(null);
  const recordingRef = useRef<Recording | null>(null);
  const onTranscriptRef = useRef(onTranscript);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  });

  /** Ends a recording. With cancel, the clip is thrown away instead of being turned into text. */
  const endRecording = useCallback((cancel: boolean) => {
    const recording = recordingRef.current;
    if (recording === null) return;
    if (cancel) recording.cancelled = true;
    if (recording.recorder.state === "recording") recording.recorder.stop();
  }, []);

  const stop = useCallback(() => {
    if (recordingRef.current !== null) {
      endRecording(false);
      return;
    }
    const session = sessionRef.current;
    if (session === null) return;
    session.stopped = true;
    session.stoppedBy = "tap";
    sessionRef.current = null;
    session.recognition.stop();
    setListening(false);
  }, [endRecording]);

  // Generation started: stop listening. The session's own onend clears the "listening" state.
  useEffect(() => {
    if (!disabled) return;
    endRecording(true);
    const session = sessionRef.current;
    if (session !== null) {
      session.stopped = true;
      session.stoppedBy = "disabled";
      session.recognition.stop();
    }
  }, [disabled, endRecording]);

  // Leaving the screen: let go of the microphone.
  useEffect(() => {
    return () => {
      endRecording(true);
      const session = sessionRef.current;
      if (session !== null) {
        session.stopped = true;
        session.stoppedBy = "unmount";
        session.recognition.stop();
      }
    };
  }, [endRecording]);

  // Record a clip here and let the server turn it into text.
  const startRecording = useCallback(async () => {
    setProblem(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setProblem(MIC_BLOCKED);
      return;
    }
    const mimeType = pickMimeType();
    const recorder = new MediaRecorder(stream, mimeType === undefined ? undefined : { mimeType });
    const chunks: Blob[] = [];
    const recording: Recording = { recorder, cancelled: false };
    recordingRef.current = recording;
    const timer = setTimeout(() => {
      if (recorder.state === "recording") recorder.stop();
    }, MAX_RECORD_MS);

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    recorder.onstop = () => {
      clearTimeout(timer);
      stream.getTracks().forEach((track) => track.stop());
      recordingRef.current = null;
      setListening(false);
      if (recording.cancelled) return;
      const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || "audio/webm" });
      if (blob.size < 1000) {
        setProblem("Didn't catch that. Tap the microphone and try speaking again.");
        return;
      }
      setTranscribing(true);
      transcribeAudio(blob, language)
        .then((text) => {
          if (text === "") setProblem("Didn't catch that. Tap the microphone and try speaking again.");
          else onTranscriptRef.current(text);
        })
        .catch((error) => {
          // The server has no speech service switched on (503 voice_unavailable). Forget the saved
          // choice so the next tap tries this phone's own voice typing again.
          if (error instanceof ApiError && error.code === "voice_unavailable") {
            serverVoiceOff = true;
            forgetServer();
          }
          setProblem(error instanceof ApiError ? error.message : "Voice typing failed. You can type your request instead.");
        })
        .finally(() => setTranscribing(false));
    };
    recorder.start();
    setListening(true);
  }, [language]);

  const toggle = useCallback(() => {
    if (sessionRef.current !== null || recordingRef.current !== null) {
      stop();
      return;
    }
    if (transcribing) return;
    const Recognition = getRecognitionConstructor();
    const debugOn = new URLSearchParams(window.location.search).has("voicedebug");
    if (Recognition === null || prefersServer()) {
      if (debugOn) setDebug([...debugHeader(language), "path: server recording"]);
      if (canRecord()) void startRecording();
      return;
    }

    setProblem(null);
    const began = Date.now();
    const note = (text: string) => {
      if (debugOn) setDebug((old) => [...old.slice(-14), `${((Date.now() - began) / 1000).toFixed(1)}s ${text}`]);
    };
    if (debugOn) setDebug([...debugHeader(language), "path: phone speech service"]);
    const recognition = new Recognition();
    recognition.lang = language;
    recognition.continuous = false;
    recognition.interimResults = true;
    const session: Session = { recognition, stopped: false, heard: "", audio: false, stoppedBy: "" };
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
      note(`error ${event?.error ?? "?"} stopped ${session.stopped}${session.stopped ? ` by ${session.stoppedBy}` : ""} audio ${session.audio} canRecord ${canRecord()}`);
      if (sessionRef.current === session) {
        sessionRef.current = null;
        setListening(false);
      }
      // The person tapped Stop after 2 seconds or more and the phone never began capturing sound
      // (seen in the owner's ?voicedebug log: aborted, stopped by tap, audio false after 4s).
      // That is the phone's speech service failing, so it is reported like the other case.
      const stoppedTooLate = session.stopped && session.stoppedBy === "tap" && Date.now() - began >= 2000;
      if (session.stopped && !(stoppedTooLate && event?.error === "aborted" && !session.audio)) {
        note("no message: session was stopped");
        return;
      }
      if (event?.error === "aborted" && !session.audio) {
        // Not the person's doing and no sound was ever captured: the phone's speech service gave up.
        if (canRecord() && !serverVoiceOff) {
          rememberServer();
          note("message: use server next time");
          setProblem("This phone's own voice typing isn't working. Tap the microphone again, or type your request.");
          return;
        }
        note("message: speech service stopped");
        setProblem(
          "Your phone's speech service stopped before it heard anything. Check that the Google app is allowed to use the microphone, or type your request instead.",
        );
        return;
      }
      note(`message: ${problemText(event?.error) === null ? "none" : "other"}`);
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
  }, [language, stop, startRecording, transcribing]);

  return { supported, listening, transcribing, problem, debug, toggle, stop };
}
