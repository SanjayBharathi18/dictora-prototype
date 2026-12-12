import { languageName } from "../../shared/i18n/languages.ts";
import { sourceLabel } from "../../shared/record/provenance.ts";
import type { EmergencyKind, InboxItem, ReplyPreview } from "../../shared/schemas/patient.ts";

/**
 * The doctor inbox's words (CH-12.R6), without the page: kept apart so they can be tested in Node. The doctor
 * side of the app is in English; her words are shown as she said them, with the English when there is one.
 */

const EMERGENCY: Record<EmergencyKind, string> = {
  chest_pain: "chest pain",
  breathless: "breathlessness",
  fainting: "fainting",
  bleeding: "bleeding",
  clot_signs: "signs of a clot",
  fall: "a fall",
  confusion: "confusion",
  stroke: "signs of a stroke",
  allergy: "a severe allergy",
  self_harm: "self-harm",
};

export function kindLine(i: InboxItem): string {
  if (i.kind === "forward") return "Question for you";
  return i.emergency ? `Emergency alert · ${EMERGENCY[i.emergency]}` : "Emergency alert";
}

export type Tone = "danger" | "warn" | "done" | "";

export function statusLine(i: InboxItem): { text: string; tone: Tone } {
  if (i.kind === "alert")
    return i.status === "new" ? { text: "New", tone: "danger" } : { text: "Seen", tone: "" };
  return i.status === "open"
    ? { text: "Waiting for your reply", tone: "warn" }
    : { text: "Replied", tone: "done" };
}

/** "Meenakshi Sundaram · 64 · F · speaks Tamil". */
export function patientLine(i: InboxItem): string {
  const p = i.patient;
  return [p.name || "Patient", p.ageYears ?? null, p.sex, `speaks ${languageName(p.language)}`]
    .filter((x) => x !== null && x !== "")
    .join(" · ");
}

/** "Asked by her son", when family asked for her. */
export function askedByLine(i: InboxItem): string | null {
  if (!i.askedBy) return null;
  const whose = i.patient.sex === "F" ? "her" : i.patient.sex === "M" ? "his" : "their";
  return `Asked by ${whose} ${i.askedBy}`;
}

/** The English of her words: shown under them, or why there is none (zero keys: not translated). */
export function englishLine(i: InboxItem): string | null {
  if (i.lang === "en-IN" || (i.english && i.english.trim() === i.text.trim())) return null;
  if (i.english) return `In English: ${i.english}`;
  return "Not translated: this server has no translation key. Her words are as she said them.";
}

/** What the preview means for what she will read. */
export function previewNote(p: ReplyPreview): string {
  const lang = languageName(p.lang);
  switch (p.mode) {
    case "live":
      return `She will read this in ${lang}. Check the back-translation says what you meant, then Send.`;
    case "same":
      return "She reads English: your reply is sent as you wrote it.";
    case "unfaithful":
      return `The ${lang} translation failed a check (a number or a medicine changed), so she will see your English, with a note in ${lang} that it is in English.`;
    default:
      return `No translation key on this server: she will see your English, with a note in ${lang} that it is in English.`;
  }
}

/** The record lines sent with her question, each with its source label (C19), worded for the doctor ("her upload"). */
export function quoteLines(i: InboxItem): { label: string; quote: string }[] {
  return i.quotes.map((q) => ({
    label: sourceLabel(
      q.sourceKey,
      { doctor: q.doctor, hospital: q.hospital, date: q.date, reader: "doctor" },
      "en-IN",
    ).text,
    quote: q.quote,
  }));
}

const WHEN = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "10 Dec, 14:05" (India time). */
export function whenText(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : WHEN.format(d);
}

/** Whether the reply box needs a new preview: the text changed since the last one. */
export function needsPreview(text: string, previewedText: string | null): boolean {
  return !text.trim() || previewedText === null || previewedText.trim() !== text.trim();
}
