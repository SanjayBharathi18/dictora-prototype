import { MEENAKSHI, MEENAKSHI_PATIENT, MEENAKSHI_VISITS } from "../demo/meenakshi.ts";
import { ConsultationNote } from "../schemas/note.ts";
import { extractLine, type RecordExtract } from "../schemas/record-extract.ts";
import type { RecordItem, RecordView, RecordVisit } from "./view.ts";

/**
 * Meenakshi's record as a `RecordView`, from `shared/demo/meenakshi.ts`, for the unit tests of the brief, the
 * loops, the chunks and the ask engine: the same three visits the seed writes, dated back from `today`, at
 * City District Hospital with Dr Ananya Rao. Fictional (C9).
 */

const DAY_MS = 86_400_000;
export const addDays = (day: string, n: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

export function demoRecord(today = "2026-12-11"): RecordView {
  const visits: RecordVisit[] = MEENAKSHI_VISITS.map((v) => {
    const date = addDays(today, -v.daysAgo);
    return {
      id: v.id,
      date,
      confirmedAt: `${date}T06:30:00.000Z`,
      hospitalId: "h-default",
      hospital: "City District Hospital",
      department: "General Medicine OPD",
      doctorId: "d-default",
      doctor: "Dr Ananya Rao",
      specialty: "General medicine",
      hidden: false,
      demo: true,
      noteVersion: 1,
      note: ConsultationNote.parse(v.note),
      transcript: v.transcript.map((l, i) => ({
        speaker: l.speaker,
        lang: l.lang,
        text: l.text,
        english: l.english,
        at: `${date}T06:${String(i).padStart(2, "0")}:00.000Z`,
      })),
    };
  }).sort((a, b) => b.date.localeCompare(a.date));
  return {
    patient: {
      id: MEENAKSHI.patientId,
      name: MEENAKSHI_PATIENT.name,
      ageYears: MEENAKSHI_PATIENT.ageYears,
      sex: MEENAKSHI_PATIENT.sex,
      language: MEENAKSHI_PATIENT.preferredLanguage,
      allergies: [...MEENAKSHI_PATIENT.allergies],
      chronic: [...MEENAKSHI_PATIENT.chronic],
    },
    visits,
    items: [],
    hiddenCount: 0,
  };
}

/** A lab report upload with an HbA1c line, as CH-11 would store it read by AI. */
export function hba1cReport(date: string, id = "item-hba1c"): RecordItem {
  const extract: RecordExtract = {
    docType: "lab_report",
    title: "HbA1c report",
    date,
    facility: "Jayanagar Diagnostics",
    author: null,
    lines: [
      extractLine({
        id: "l1",
        kind: "lab_value",
        text: "Glycated haemoglobin (HbA1c) 7.9 %",
        test: "Glycated haemoglobin (HbA1c)",
        value: "7.9",
        unit: "%",
        refRange: "4.0-5.6",
        flag: "high",
      }),
    ],
  };
  return {
    id,
    kind: "upload",
    title: "HbA1c report",
    date,
    createdAt: `${date}T09:00:00.000Z`,
    source: "Jayanagar Diagnostics",
    author: null,
    text: null,
    extract,
    extractMode: "demo",
    hasFile: false,
    mime: null,
    pages: null,
    hidden: false,
    demo: true,
  };
}
