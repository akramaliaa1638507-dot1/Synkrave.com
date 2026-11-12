"use client";

import { useSyncExternalStore } from "react";

/** The on-screen keyboard counts as open when it covers more than this many pixels. */
const KEYBOARD_MIN_PX = 150;

function subscribe(onChange: () => void): () => void {
  const viewport = window.visualViewport;
  if (viewport === null) return () => undefined;
  viewport.addEventListener("resize", onChange);
  viewport.addEventListener("scroll", onChange);
  return () => {
    viewport.removeEventListener("resize", onChange);
    viewport.removeEventListener("scroll", onChange);
  };
}

function getSnapshot(): number {
  const viewport = window.visualViewport;
  // A pinch zoom also makes the visual viewport smaller, so it is not a keyboard.
  if (viewport === null || viewport.scale > 1.01) return 0;
  const covered = window.innerHeight - viewport.height;
  return covered > KEYBOARD_MIN_PX ? Math.round(viewport.height) : 0;
}

function getServerSnapshot(): number {
  return 0;
}

/**
 * 0 while the on-screen keyboard is closed, otherwise the height in pixels that is still visible
 * above it. Phone browsers keep the page the same size when the keyboard opens, so the screens that
 * fill the display use this number as their height and hide the bottom tabs while it is not 0.
 */
export function useKeyboardHeight(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
