import { WEEKDAY_ORDER, type Weekday } from "@/types";

// "Today" is the person's local calendar date (plan Q2). Profiles saved before the survey captured a zone,
// or with a zone this runtime does not know, use this one.
export const FALLBACK_TIMEZONE = "Europe/Warsaw";

// Mirrors the length check on public.profiles.timezone, so a value that passes here never fails the save.
const MAX_TIMEZONE_LENGTH = 64;
const DAY_MS = 24 * 60 * 60 * 1000;

export function isValidTimezone(value: string): boolean {
  if (value.length === 0 || value.length > MAX_TIMEZONE_LENGTH) {
    return false;
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function localDate(now: Date, timezone: string | null): string {
  const timeZone = timezone !== null && isValidTimezone(timezone) ? timezone : FALLBACK_TIMEZONE;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

// ISO dates are calendar dates, so they are read and shifted in UTC to stay clear of DST.
function parseIsoDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00Z`);
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = parseIsoDate(value);
  // The second test refuses a day that rolls over, such as 30 February.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export function shiftDate(isoDate: string, days: number): string {
  return new Date(parseIsoDate(isoDate).getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

export function weekdayOf(isoDate: string): Weekday {
  // getUTCDay counts from Sunday; WEEKDAY_ORDER starts on Monday.
  return WEEKDAY_ORDER[(parseIsoDate(isoDate).getUTCDay() + 6) % 7];
}

export function previousDate(isoDate: string): string {
  return shiftDate(isoDate, -1);
}

// The Monday of the date's Mon-Sun week.
export function weekStart(isoDate: string): string {
  return shiftDate(isoDate, -WEEKDAY_ORDER.indexOf(weekdayOf(isoDate)));
}
