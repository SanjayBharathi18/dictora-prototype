/**
 * Calendar days as `YYYY-MM-DD` text, and the day and time in India (IST: UTC+5:30 all year, no daylight
 * saving). Pure: "now" is the caller's.
 */

const DAY_MS = 86_400_000;
const IST_MS = 330 * 60_000;

/**
 * The date in India at a moment (now by default): a Date, its milliseconds or an ISO time. A time given as
 * text that does not parse reads as its first ten characters.
 */
export function istDay(at: Date | number | string = new Date()): string {
  const ms = typeof at === "string" ? Date.parse(at) : typeof at === "number" ? at : at.getTime();
  if (typeof at === "string" && Number.isNaN(ms)) return at.slice(0, 10);
  return new Date(ms + IST_MS).toISOString().slice(0, 10);
}

/** The time in India of an ISO time, "HH:MM" on the 24-hour clock. */
export function istTime(iso: string): string {
  return new Date(Date.parse(iso) + IST_MS).toISOString().slice(11, 16);
}

/** `day` moved by `n` days (negative goes back). A time after the date is ignored. */
export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day.slice(0, 10)}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Whole calendar days from one date to another (a time after the date is ignored); null when either isn't one. */
export function daysBetween(from: string, to: string): number | null {
  const day = (s: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY_MS : null;
  };
  const a = day(from);
  const b = day(to);
  return a === null || b === null ? null : b - a;
}
