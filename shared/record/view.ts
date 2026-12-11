import type { LangCode } from "../schemas/api.ts";
import type { ConsultationNote } from "../schemas/note.ts";
import type { RecordItemKind, SourceKey, TranscriptLine } from "../schemas/platform.ts";
import type { ExtractMode, RecordExtract } from "../schemas/record-extract.ts";
import { sourceLabel } from "./provenance.ts";

/**
 * Her record as the brief, the open loops, the chunks and the ask engine read it (CH-10): plain data, loaded
 * once per request by `loadRecord()` (server/record/record.ts) for one audience. For a doctor she shares with,
 * hidden visits and items are already left out and only counted.
 */

export type RecordVisit = {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  confirmedAt: string | null;
  hospitalId: string;
  hospital: string | null;
  /** The hospital's department, e.g. "Orthopaedics OPD": a referral "to Orthopaedics" closes there. */
  department: string | null;
  doctorId: string | null;
  doctor: string | null;
  specialty: string | null;
  hidden: boolean;
  /** At a fictional demo hospital (C9). */
  demo: boolean;
  noteVersion: number;
  note: ConsultationNote;
  transcript: TranscriptLine[];
};

export type RecordItem = {
  id: string;
  kind: RecordItemKind;
  title: string;
  /** The document's own date; null when it has none. */
  date: string | null;
  createdAt: string;
  /** Where it is from: the lab, the hospital, or what she typed. */
  source: string;
  author: string | null;
  text: string | null;
  extract: RecordExtract | null;
  extractMode: ExtractMode | null;
  hasFile: boolean;
  mime: string | null;
  pages: number | null;
  hidden: boolean;
  demo: boolean;
};

export type RecordPatient = {
  id: string;
  name: string;
  ageYears: number | null;
  sex: "M" | "F" | "O" | null;
  language: LangCode;
  /** On her file at the hospital (the list the consult screen checks prescriptions against). */
  allergies: string[];
  chronic: string[];
};

export type RecordView = {
  patient: RecordPatient;
  /** Confirmed visits, newest first. */
  visits: RecordVisit[];
  /** Record items, newest first (by their date, else when they were added). */
  items: RecordItem[];
  /** Visits and items she hid from this audience (always 0 for herself). */
  hiddenCount: number;
};

/** Which label a record item carries, by its kind (C19). */
export const ITEM_SOURCE: Record<RecordItemKind, SourceKey> = {
  upload: "ai_read_upload",
  recording: "patient_recording",
  abha: "abha_demo",
  guest_note: "guest_note",
};

/**
 * A record item's label, as every screen, share and answer shows it (C19). A recording claims an AI summary
 * only when the LLM read it into lines; otherwise it says "Words from your recording" (CH-11, C9).
 */
export function itemLabel(it: RecordItem, lang: LangCode = "en-IN") {
  return sourceLabel(
    ITEM_SOURCE[it.kind],
    {
      doctor: it.author,
      hospital: it.source,
      date: it.date,
      ...(it.kind === "recording"
        ? { summarised: it.extractMode === "live" && (it.extract?.lines.length ?? 0) > 0 }
        : {}),
    },
    lang,
  );
}

/** An item's date for ordering: its own, else the day it was added. */
export const itemDay = (i: Pick<RecordItem, "date" | "createdAt">): string =>
  i.date ?? i.createdAt.slice(0, 10);

/** What the doctor said in a visit, as said: each transcript line by the doctor, in time order. */
export function doctorLines(v: RecordVisit): TranscriptLine[] {
  return v.transcript.filter((l) => l.speaker === "doctor");
}

/** A transcript line as one English sentence, with the original words when they differ. */
export function lineText(l: TranscriptLine): string {
  const english = l.english?.trim();
  return english && english !== l.text.trim() ? `${english} (said: ${l.text.trim()})` : l.text.trim();
}
