import type { LangCode } from "../../shared/schemas/api.ts";

export function fmtDuration(sec: number | null | undefined): string {
  if (sec == null) return "—";
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** How long something took, short and never like a clock time: "8 min" (to the minute), or "45 s" (BUG-173). */
export function fmtMinutes(sec: number): string {
  return sec < 60 ? `${Math.round(sec)} s` : `${Math.round(sec / 60)} min`;
}

export function fmtDurationLong(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m ? `${m} min ${s} s` : `${s} s`;
}

/**
 * A list of items as one line: `sep` between them, but only a space after an item that is already a sentence
 * (ends in . ! or ?), so advice never reads "…every day.; Watch for…" (BUG-172).
 */
export function joinItems(items: string[], sep = "; "): string {
  let line = "";
  for (const item of items.map((s) => s.trim()).filter(Boolean))
    line = line ? `${line}${/[.!?]$/.test(line) ? " " : sep}${item}` : item;
  return line;
}

/**
 * "12 Dec 2026": the day in India. The doctor's screens use English; the patient app passes her language, which
 * writes the day as `labelDate` does on her other screens ("12 டிச., 2026", BUG-181).
 */
export function fmtDate(iso: string, lang: LangCode = "en-IN"): string {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(iso + "T00:00:00+05:30") : new Date(iso);
  return new Intl.DateTimeFormat(lang, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(d);
}

/** "9:12 pm": the time in India, in English unless a language is given. */
export function fmtTime(iso: string, lang: LangCode = "en-IN"): string {
  return new Intl.DateTimeFormat(lang, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(new Date(iso));
}

export function sexLabel(s: string | null): string {
  return s === "M" ? "Male" : s === "F" ? "Female" : s === "O" ? "Other" : "—";
}

export function maskPhone(p: string | null): string {
  return p ? `••••${p.slice(-5)}` : "—";
}
