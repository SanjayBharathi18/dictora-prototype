import type { LangCode } from "../schemas/api.ts";
import type { ShareView, ShareViewWhat } from "../schemas/record.ts";

/**
 * Small pure helpers for sharing (CH-10): the link in her QR, the code as shown and as spoken, times in IST,
 * and her "Who opened it" log collapsed for reading. Used by her `#/share` view and the doctor's page.
 */

const trim = (base: string) => base.replace(/\/+$/, "");

/** The doctor's page, where the code is typed. `base` is PUBLIC_URL when hosted, else this page's origin. */
export function recordPage(base: string | null, origin: string): string {
  return `${trim(base ?? origin)}/record/`;
}

/** The link in her QR: the doctor's page with the token, which claims the share when opened. */
export function recordLink(base: string | null, token: string, origin: string): string {
  return `${recordPage(base, origin)}?t=${encodeURIComponent(token)}`;
}

/** "482913" → "482 913", easier to read out and type. */
export function formatCode(code: string): string {
  return /^\d{6}$/.test(code) ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

/** The code for a voice: digits apart, so it reads "4 8 2, 9 1 3", not "four hundred and eighty-two…". */
export function spokenCode(code: string): string {
  const d = code.replace(/\D/g, "").split("");
  return d.length === 6 ? `${d.slice(0, 3).join(" ")}, ${d.slice(3).join(" ")}` : d.join(" ");
}

const IST = "Asia/Kolkata";

/** "10:57 am" in IST, in her language. */
export function timeText(iso: string, lang: LangCode): string {
  return new Intl.DateTimeFormat(lang, { hour: "numeric", minute: "2-digit", timeZone: IST }).format(
    new Date(iso),
  );
}

/** "12 Dec, 10:42 am" in IST, in her language. */
export function dateTimeText(iso: string, lang: LangCode): string {
  return new Intl.DateTimeFormat(lang, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: IST,
  }).format(new Date(iso));
}

/** One line of her log: what was opened, its own date when it has one, and how many times. `at`: the latest. */
export type ViewLine = { at: string; what: ShareViewWhat; date: string | null; count: number };

/**
 * Her "Who opened it" log for reading (R1.6), newest first: the same kind of read of the same thing in the same
 * minute is one line ("Opened the summary ×3"), and status checks one after another are one line.
 */
export function collapseViews(views: readonly ShareView[]): ViewLine[] {
  const out: ViewLine[] = [];
  for (const v of views) {
    const last = out[out.length - 1];
    const same =
      last &&
      last.what === v.what &&
      last.date === v.date &&
      (v.what === "status" || last.at.slice(0, 16) === v.at.slice(0, 16));
    if (same) last.count++;
    else out.push({ at: v.at, what: v.what, date: v.date, count: 1 });
  }
  return out;
}

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();

/**
 * True when a line of a visit or item holds the quote a brief line or answer rests on (to mark it in the source
 * view), or, for a line of 12 letters or more, when the quote holds the line (a diagnosis and the words said).
 */
export function holdsQuote(line: string | null | undefined, quote: string | null | undefined): boolean {
  if (!line || !quote) return false;
  const a = words(line);
  const q = words(quote);
  if (!a || !q) return false;
  return a.includes(q) || (a.length >= 12 && q.includes(a));
}
