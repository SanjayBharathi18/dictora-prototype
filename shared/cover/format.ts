import type { LangCode } from "../schemas/api.ts";

/**
 * Numbers and dates for P3's phrases (C5). They go into every language as variables, written with Indian
 * grouping and Latin digits, so "₹65,000" and "2,16,265" read the same in Tamil, Marathi or Bengali (whose
 * default digits differ) and a check can find them.
 */

const NUM = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

/** 65000 → "₹65,000"; 100000 → "₹1,00,000"; 32063.79 → "₹32,063.79". */
export function inr(n: number): string {
  return `₹${NUM.format(n)}`;
}

/** 216265 → "2,16,265". */
export function count(n: number): string {
  return NUM.format(n);
}

const ISO_RE = /^(\d{4})-(\d{2})(?:-(\d{2}))?/;

function format(iso: string, lang: LangCode, withDay: boolean): string {
  const m = ISO_RE.exec(iso);
  if (!m) return iso;
  const day = m[3] && withDay ? Number(m[3]) : null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, day ?? 1));
  const opts: Intl.DateTimeFormatOptions = { month: "long", year: "numeric", timeZone: "UTC" };
  if (day) opts.day = "numeric";
  try {
    return new Intl.DateTimeFormat(`${lang}-u-nu-latn`, opts).format(d);
  } catch {
    return new Intl.DateTimeFormat("en-IN", opts).format(d);
  }
}

/** "2026-03" or "2026-03-15" → "March 2026", in her language's month names, Latin digits. */
export function monthText(iso: string, lang: LangCode): string {
  return format(iso, lang, false);
}

/** "2026-12-10" → "10 December 2026"; a month alone ("2026-03") → "March 2026". */
export function dateText(iso: string, lang: LangCode): string {
  return format(iso, lang, true);
}
