import type { LangCode } from "../schemas/api.ts";
import type { SourceKey, SourceLabel } from "../schemas/platform.ts";

/**
 * Source labels (C19, platform.md §4.0). Every line of her record carries exactly one, and its words
 * come only from here, so a label reads the same on every screen, share and answer.
 *
 *   doctor_confirmed   Doctor-confirmed · Dr X · date
 *   transcript         What was said in the visit · Dr X · date
 *   patient_recording  AI summary of your recording · not checked by a doctor
 *   ai_read_upload     Read by AI from your upload · not checked by a doctor
 *   abha_demo          ABHA record (demo) · hospital · date
 *   guest_note         Note by Dr X (guest, hospital) · not through Dictora
 */
export type SourceMeta = { doctor?: string | null; hospital?: string | null; date?: string | null };

/** "2026-08-12" → "12 Aug 2026" (in the language's own month names). Not a date: as given. */
export function labelDate(date: string, lang: LangCode = "en-IN"): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) return date;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (lang === "en-IN") return `${Number(m[3])} ${MONTHS[d.getUTCMonth()]} ${m[1]}`;
  try {
    return new Intl.DateTimeFormat(lang, {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(d);
  } catch {
    return `${Number(m[3])} ${MONTHS[d.getUTCMonth()]} ${m[1]}`;
  }
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const join = (...parts: (string | null | undefined)[]) => parts.filter((p) => p && p.trim()).join(" · ");

export function sourceLabel(key: SourceKey, meta: SourceMeta = {}, _lang: LangCode = "en-IN"): SourceLabel {
  // English words for now, so the date is English too; the 7 languages come with the interface text.
  const date = meta.date ? labelDate(meta.date, "en-IN") : null;
  const text = (() => {
    switch (key) {
      case "doctor_confirmed":
        return join("Doctor-confirmed", meta.doctor, date);
      case "transcript":
        return join("What was said in the visit", meta.doctor, date);
      case "patient_recording":
        return "AI summary of your recording · not checked by a doctor";
      case "ai_read_upload":
        return "Read by AI from your upload · not checked by a doctor";
      case "abha_demo":
        return join("ABHA record (demo)", meta.hospital, date);
      case "guest_note": {
        const who = [meta.doctor || "a doctor", meta.hospital ? `(guest, ${meta.hospital})` : "(guest)"].join(
          " ",
        );
        return `Note by ${who} · not through Dictora`;
      }
    }
  })();
  return { key, text };
}
