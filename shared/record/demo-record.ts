import { DISCHARGE_VISIT, PLANNING_VISIT } from "../demo/knee-journey.ts";
import { BANYAN_TREE, MEENAKSHI, MEENAKSHI_PATIENT, MEENAKSHI_VISITS, VIKRAM } from "../demo/meenakshi.ts";
import { ConsultationNote } from "../schemas/note.ts";
import { extractLine, type RecordExtract } from "../schemas/record-extract.ts";
import { addDays } from "../time/days.ts";
import type { RecordItem, RecordView, RecordVisit } from "./view.ts";

/**
 * Meenakshi's record as a `RecordView`, from `shared/demo/meenakshi.ts`, for the unit tests of the brief, the
 * loops, the chunks and the ask engine: the same three visits the seed writes, dated back from `today`, at
 * City District Hospital with Dr Ananya Rao. Fictional (C9).
 */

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

/**
 * Her record after the "After surgery" demo step (CH-16): the GP visits, then Dr Vikram Shetty's planning visit
 * (20 days back: "I advise a right total knee replacement") and his discharge visit (7 days back: "Status post
 * right total knee replacement"), at Banyan Tree. Fictional (C9).
 */
export function kneeRecord(today = "2026-12-12"): RecordView {
  const record = demoRecord(today);
  const banyan = [PLANNING_VISIT, DISCHARGE_VISIT].map((j): RecordVisit => {
    const date = addDays(today, -j.daysAgo);
    return {
      id: j.id,
      date,
      confirmedAt: `${date}T06:30:00.000Z`,
      hospitalId: BANYAN_TREE.id,
      hospital: BANYAN_TREE.name,
      department: BANYAN_TREE.department,
      doctorId: VIKRAM.id,
      doctor: VIKRAM.name,
      specialty: VIKRAM.specialty,
      hidden: false,
      demo: true,
      noteVersion: 1,
      note: ConsultationNote.parse(j.note),
      transcript: j.transcript.map((l, i) => ({
        speaker: l.speaker,
        lang: l.lang,
        text: l.text,
        english: l.english,
        at: `${date}T06:${String(i).padStart(2, "0")}:00.000Z`,
      })),
    };
  });
  record.visits = [...banyan, ...record.visits].sort((a, b) => b.date.localeCompare(a.date));
  return record;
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
