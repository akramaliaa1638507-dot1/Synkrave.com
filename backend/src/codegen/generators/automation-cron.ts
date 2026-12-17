/**
 * Turns the schedule text of a spec ("every weekday at 9am") into a cron expression (phase 16).
 * Pure and deliberately small. It understands a handful of common phrasings and a raw five field cron
 * expression. Anything else gets a default and is reported as NOT exact, so the README of the generated
 * project can tell the customer to check it. Vercel cron runs in UTC, so a time in the text is taken as
 * UTC and the README says so.
 */

export interface CronGuess {
  cron: string;
  /** False when the text could not be fully understood and the default (or a default time) was used. */
  exact: boolean;
}

export const DEFAULT_CRON = "0 9 * * *";

const DAYS: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

function timeOf(text: string): { h: number; m: number } | undefined {
  const match =
    /\bat\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/.exec(text) ??
    /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/.exec(text) ??
    /\b(\d{1,2}):(\d{2})()\b/.exec(text);
  if (match === null) return undefined;
  let h = Number(match[1]);
  const m = match[2] === undefined || match[2] === "" ? 0 : Number(match[2]);
  const meridiem = match[3];
  if (meridiem === "pm" && h < 12) h += 12;
  if (meridiem === "am" && h === 12) h = 0;
  if (!Number.isInteger(h) || h < 0 || h > 23 || m < 0 || m > 59) return undefined;
  return { h, m };
}

export function parseSchedule(text: string): CronGuess {
  const t = text.trim().toLowerCase();
  if (/^[\d*/,-]+(?:\s+[\d*/,-]+){4}$/.test(t)) return { cron: t, exact: true };

  if (/\bevery\s+minute\b/.test(t)) return { cron: "* * * * *", exact: true };
  const every = /\bevery\s+(\d{1,2})\s*(minutes?|mins?|hours?|hrs?)\b/.exec(t);
  if (every !== null) {
    const n = Number(every[1]);
    const unit = every[2] ?? "";
    if (unit.startsWith("m") && n >= 1 && n <= 59) return { cron: `*/${n} * * * *`, exact: true };
    if (unit.startsWith("h") && n >= 1 && n <= 23) return { cron: `0 */${n} * * *`, exact: true };
    return { cron: DEFAULT_CRON, exact: false };
  }
  if (/\b(?:hourly|every\s+hour)\b/.test(t)) return { cron: "0 * * * *", exact: true };

  const time = timeOf(t);
  const at = time === undefined ? { h: 9, m: 0 } : time;
  const exact = time !== undefined;

  if (/\bweekdays?\b|\bmonday\s+(?:to|through|-)\s+friday\b|\bmon\s*-\s*fri\b/.test(t)) {
    return { cron: `${at.m} ${at.h} * * 1-5`, exact };
  }
  const day = /\b(sunday|sun|monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat)\b/.exec(t);
  if (day !== null && day[1] !== undefined) {
    return { cron: `${at.m} ${at.h} * * ${DAYS[day[1]] ?? 1}`, exact };
  }
  if (/\b(?:daily|every\s+day|each\s+day|everyday)\b/.test(t)) {
    return { cron: `${at.m} ${at.h} * * *`, exact };
  }
  return { cron: DEFAULT_CRON, exact: false };
}
