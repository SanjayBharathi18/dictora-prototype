import { randomUUID } from "node:crypto";
import type { Repos } from "./repos.ts";
import { nowIso, todayIst } from "./repos.ts";
import { emptyNote, type ConsultationNote } from "../../shared/schemas/note.ts";
import type { PatientInput } from "../../shared/schemas/api.ts";
import { parsePlan } from "../../shared/parse/plan-router.ts";
import { parseDiagnosis } from "../../shared/parse/diagnosis.ts";
import { parseFindings } from "../../shared/parse/findings.ts";
import { applyPatch, toPatch } from "../../shared/clinical/stage-patch.ts";
import { DEMO_PHONE } from "../../shared/demo/script.ts";

type SeedPatient = PatientInput & { key: string };

const PATIENTS: SeedPatient[] = [
  {
    key: "priya",
    name: "Priya Sharma",
    ageYears: 29,
    sex: "F",
    phone: "9000000011",
    abhaNumber: null,
    preferredLanguage: "hi-IN",
    allergies: [],
    chronic: [],
  },
  {
    key: "irfan",
    name: "Mohammed Irfan",
    ageYears: 52,
    sex: "M",
    phone: "9000000012",
    abhaNumber: null,
    preferredLanguage: "hi-IN",
    allergies: [],
    chronic: ["Type 2 diabetes", "Hypertension"],
  },
  {
    key: "suresh",
    name: "Suresh Gowda",
    ageYears: 38,
    sex: "M",
    phone: "9000000013",
    abhaNumber: null,
    preferredLanguage: "kn-IN",
    allergies: [],
    chronic: [],
  },
  {
    key: "ramesh",
    name: "Ramesh Kumar",
    ageYears: 45,
    sex: "M",
    phone: DEMO_PHONE,
    abhaNumber: null,
    preferredLanguage: "hi-IN",
    allergies: ["penicillin"],
    chronic: [],
  },
  {
    key: "lakshmi",
    name: "Lakshmi",
    ageYears: 62,
    sex: "F",
    phone: "9000000015",
    abhaNumber: null,
    preferredLanguage: "ta-IN",
    allergies: [],
    chronic: ["Hypothyroidism"],
  },
  {
    key: "anjali",
    name: "Anjali Das",
    ageYears: 24,
    sex: "F",
    phone: "9000000016",
    abhaNumber: null,
    preferredLanguage: "bn-IN",
    allergies: [],
    chronic: [],
  },
];

function daysAgo(n: number): string {
  return todayIst(new Date(Date.now() - n * 86400000));
}

function buildNote(
  allergies: string[],
  findings: string,
  diagnosis: string,
  plan: string,
  chief: string,
): ConsultationNote {
  const ctx = { allergies };
  let note = emptyNote();
  note.chiefComplaint = chief;
  for (const [stage, raw] of [
    ["findings", parseFindings(findings)],
    ["diagnosis", parseDiagnosis(diagnosis)],
    ["plan", parsePlan(plan)],
  ] as const) {
    note = applyPatch(note, toPatch(stage, raw, "doctor", randomUUID, ctx, note), ctx).note;
  }
  for (const rx of note.plan.rx) rx.readBack = "confirmed";
  return note;
}

function addDoneVisit(
  repos: Repos,
  patientId: string,
  date: string,
  token: number,
  duration: number,
  note: ConsultationNote,
): void {
  const v = repos.visits.create(patientId, token, date);
  const started = new Date(Date.now() - (duration + 600) * 1000).toISOString();
  repos.db.prepare("UPDATE visit SET started_at = ? WHERE id = ?").run(started, v.id);
  repos.visits.setConsent(v.id, {
    given: true,
    method: "voice",
    language: "hi-IN",
    transcript: "haan",
    at: started,
  });
  repos.notes.forcePut(v.id, note, true);
  repos.visits.confirm(v.id, new Date(Date.parse(started) + duration * 1000).toISOString(), duration);
  repos.audit.add(v.id, "ai_fill", { items: 6, seed: true });
  for (const n of note.plan.nursing) repos.nursing.create(v.id, n.id, n.details);
}

export function seedIfEmpty(repos: Repos): boolean {
  const n = (repos.db.prepare("SELECT COUNT(*) AS n FROM patient").get() as { n: number }).n;
  if (n > 0) return false;
  seed(repos);
  return true;
}

export function resetDemo(repos: Repos): void {
  repos.db.exec(
    "DELETE FROM nursing_task; DELETE FROM transcript_segment; DELETE FROM audit_event; DELETE FROM note; DELETE FROM visit; DELETE FROM patient; DELETE FROM idempotency;",
  );
  seed(repos);
}

export function seed(repos: Repos): void {
  const ids: Record<string, string> = {};
  repos.db.transaction(() => {
    for (const p of PATIENTS) {
      const { key, ...input } = p;
      ids[key] = repos.patients.create(input).id;
    }
    const today = todayIst();

    addDoneVisit(
      repos,
      ids["ramesh"]!,
      daysAgo(49),
      22,
      200,
      buildNote(
        ["penicillin"],
        "temp 99.8, pulse 84, throat mildly congested",
        "URTI",
        "Paracetamol 500 one tablet twice daily after food for 3 days. Cetirizine 10 one tablet at night for 3 days. Steam inhalation.",
        "Cold and mild fever for 2 days",
      ),
    );
    addDoneVisit(
      repos,
      ids["irfan"]!,
      daysAgo(28),
      9,
      230,
      buildNote(
        [],
        "BP 150 by 94, pulse 80, RBS 210",
        "Type 2 diabetes mellitus, uncontrolled. Hypertension",
        "Metformin 500 one tablet twice daily after food for 30 days. Telmisartan 40 one tablet once daily in the morning for 30 days. Get HbA1c and lipid profile. Review after 4 weeks.",
        "Diabetes and BP follow-up",
      ),
    );
    addDoneVisit(
      repos,
      ids["priya"]!,
      today,
      11,
      132,
      buildNote(
        [],
        "temp 101, pulse 96, throat congested, chest clear",
        "Acute viral fever",
        "Paracetamol 650 one tablet three times a day after food for 3 days. Plenty of fluids. Review after 3 days if fever persists.",
        "Fever with body ache for 2 days",
      ),
    );
    addDoneVisit(
      repos,
      ids["irfan"]!,
      today,
      12,
      185,
      buildNote(
        [],
        "BP 138 by 86, pulse 78, RBS 168",
        "Type 2 diabetes mellitus. Hypertension, controlled",
        "Metformin 500 one tablet twice daily after food for 30 days. Telmisartan 40 one tablet once daily in the morning for 30 days. Give injection tetanus toxoid 0.5 ml IM stat. Review after 4 weeks.",
        "Diabetes follow-up; small cut on hand",
      ),
    );
    for (const [key, token] of [
      ["suresh", 13],
      ["lakshmi", 15],
      ["anjali", 16],
    ] as const) {
      repos.visits.create(ids[key]!, token, today);
    }
    repos.audit.add(null, "seed", { at: nowIso() }, "system");
  })();
}

export function clearTourVisit(repos: Repos): void {
  const today = todayIst();
  const v = repos.visits.byToken(today, 14);
  if (v) repos.visits.deleteVisit(v.id);
}
