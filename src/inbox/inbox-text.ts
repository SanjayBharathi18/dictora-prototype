import { languageName } from "../../shared/i18n/languages.ts";
import { labelDate, sourceLabel } from "../../shared/record/provenance.ts";
import type { EmergencyKind, InboxItem, ReplyPreview } from "../../shared/schemas/patient.ts";

/**
 * The doctor inbox's words, without the page: kept apart so they can be tested in Node. The doctor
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

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Chest pain": an emergency kind in words, for a chip (the brief's alerts use it too). */
export function emergencyWords(kind: string): string {
  return sentence(EMERGENCY[kind as EmergencyKind] ?? "emergency");
}

export function kindLine(i: InboxItem): string {
  if (i.kind === "forward") return "Question for you";
  return i.emergency ? `Emergency: ${EMERGENCY[i.emergency]}` : "Emergency";
}

/** Needs the doctor: a new emergency alert, or a question not answered yet. */
export function needsYou(i: InboxItem): boolean {
  return i.kind === "alert" ? i.status === "new" : i.status === "open";
}

/** New alerts first, then open questions, then the rest; newest first in each (as the server sends them). */
export function inboxOrder(items: readonly InboxItem[]): InboxItem[] {
  const rank = (i: InboxItem) => (i.kind === "alert" && i.status === "new" ? 0 : needsYou(i) ? 1 : 2);
  return items
    .map((item, n) => ({ item, n }))
    .sort((a, b) => rank(a.item) - rank(b.item) || b.item.at.localeCompare(a.item.at) || a.n - b.n)
    .map((x) => x.item);
}

export type Tone = "danger" | "warn" | "verified" | "";

export function statusLine(i: InboxItem): { text: string; tone: Tone } {
  if (i.kind === "alert")
    return i.status === "new" ? { text: "New", tone: "danger" } : { text: "Seen", tone: "" };
  return i.status === "open"
    ? { text: "Waiting for your reply", tone: "warn" }
    : { text: "Replied", tone: "verified" };
}

const SEX: Record<string, string> = { F: "woman", M: "man" };

/** "64, woman, speaks Tamil": who she is, under her name. */
export function aboutLine(i: InboxItem): string {
  const p = i.patient;
  return [
    p.ageYears != null ? String(p.ageYears) : null,
    p.sex ? SEX[p.sex] : null,
    `speaks ${languageName(p.language)}`,
  ]
    .filter((x): x is string => Boolean(x))
    .join(", ");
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

/** The list row's one line: the English when there is one, else her words. */
export function snippet(i: InboxItem): string {
  return (i.english?.trim() || i.text).replace(/\s+/g, " ");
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

/** The record lines sent with her question, each with its source label, worded for the doctor ("her upload"). */
export function quoteLines(i: InboxItem): { label: string; key: string; quote: string }[] {
  return i.quotes.map((q) => ({
    label: sourceLabel(
      q.sourceKey,
      { doctor: q.doctor, hospital: q.hospital, date: q.date, reader: "doctor" },
      "en-IN",
    ).text,
    key: q.sourceKey,
    quote: q.quote,
  }));
}

/** India's offset from UTC: +5:30 all year (no daylight saving). */
const IST_MS = 330 * 60_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (n: number) => String(n).padStart(2, "0");

/**
 * A stored time in India, written by hand rather than with `Intl` (whose en-IN months differ between browsers,
 * "Sep" or "Sept"), so the inbox writes days as the record does. Not a time: null.
 */
function inIndia(iso: string): { day: string; date: string; time: string } | null {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const x = new Date(t + IST_MS);
  return {
    day: x.toISOString().slice(0, 10),
    date: `${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]}`,
    time: `${two(x.getUTCHours())}:${two(x.getUTCMinutes())}`,
  };
}

/** "10 Dec, 14:05" (India time). */
export function whenText(iso: string): string {
  const d = inIndia(iso);
  return d ? `${d.date}, ${d.time}` : "";
}

/**
 * The day in India of a date ("2026-12-06") or a stored UTC time, written as `labelDate` writes days: her
 * check-in at 02:33 on 13 Dec in India is stored as 12 Dec in UTC, and reads "13 Dec 2026". India has no
 * daylight saving, so the offset is fixed.
 */
export function indiaDay(at: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(at)) return labelDate(at);
  const d = inIndia(at);
  return d ? labelDate(d.day) : at;
}

/** The inbox head's one line: what waits for this doctor ("1 emergency alert and 2 questions wait for you."). */
export function waitingLine(items: InboxItem[]): string {
  const open = items.filter(needsYou);
  const alerts = open.filter((i) => i.kind === "alert").length;
  const questions = open.length - alerts;
  if (!open.length) return "Nothing waiting for you.";
  const a = alerts ? `${alerts} emergency ${alerts === 1 ? "alert" : "alerts"}` : "";
  const q = questions ? `${questions} ${questions === 1 ? "question" : "questions"}` : "";
  return `${[a, q].filter(Boolean).join(" and ")} ${open.length === 1 ? "waits" : "wait"} for you.`;
}

/** The list's short time (India time): "14:05" today, else "10 Dec". The open item shows both. */
export function shortWhen(iso: string, now: Date = new Date()): string {
  const d = inIndia(iso);
  if (!d) return "";
  return d.day === inIndia(now.toISOString())?.day ? d.time : d.date;
}

/** Whether the reply box needs a new preview: the text changed since the last one. */
export function needsPreview(text: string, previewedText: string | null): boolean {
  return !text.trim() || previewedText === null || previewedText.trim() !== text.trim();
}
