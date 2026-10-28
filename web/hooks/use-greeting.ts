"use client";

import { useSyncExternalStore } from "react";

function subscribe(): () => void {
  return () => undefined;
}

function hourNow(): number {
  return new Date().getHours();
}

function hourOnServer(): number {
  return -1;
}

// Built with new RegExp so the unicode letter class does not depend on the TypeScript target.
const NAME_PATTERN = new RegExp("^\\p{L}[\\p{L}\\p{M}'\u2019-]{1,29}$", "u");

/** The first name, only when displayName looks like a real name (letters only, no digits, @ or _). */
function firstNameOf(displayName: string | null): string | null {
  const text = (displayName ?? "").trim();
  if (text === "" || /[\d@_]/.test(text)) return null;
  const first = text.split(/\s+/)[0] ?? "";
  if (!NAME_PATTERN.test(first)) return null;
  return first.charAt(0).toLocaleUpperCase() + first.slice(1);
}

/**
 * "Good evening, Sara" by the clock of the device, or just "Good evening" when displayName does not
 * look like a real name. null until the browser has drawn once (the server does not know the hour).
 */
export function useGreeting(displayName: string | null): string | null {
  const hour = useSyncExternalStore(subscribe, hourNow, hourOnServer);
  if (hour < 0) return null;
  const part = hour >= 5 && hour < 12 ? "Good morning" : hour >= 12 && hour < 17 ? "Good afternoon" : "Good evening";
  const name = firstNameOf(displayName);
  return name === null ? part : `${part}, ${name}`;
}
