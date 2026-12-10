import { randomUUID } from "node:crypto";
import type { Repos } from "./repos.ts";
import { nowIso, todayIst } from "./repos.ts";
import { emptyNote, type ConsultationNote } from "../../shared/schemas/note.ts";
import type { Patient, PatientInput } from "../../shared/schemas/api.ts";
import { parsePlan } from "../../shared/parse/plan-router.ts";
import { parseDiagnosis } from "../../shared/parse/diagnosis.ts";
import { parseFindings } from "../../shared/parse/findings.ts";
import { applyPatch, toPatch } from "../../shared/clinical/stage-patch.ts";
import { DEMO_PHONE } from "../../shared/demo/script.ts";
import type { Db } from "./connection.ts";
import { seed as seedP4share } from "./seed-p4share.ts";
import { seed as seedP4sources } from "./seed-p4sources.ts";
import { seed as seedP2 } from "./seed-p2.ts";
import { seed as seedP3 } from "./seed-p3.ts";
import { seed as seedP1 } from "./seed-p1.ts";
import { seed as seedP5 } from "./seed-p5.ts";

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
  // Times on the visit's own day, in order: arrival 5–20 min before the start, then the confirm
  // (BUG-011: every arrival was the seed time, after the start; past visits started today).
  const start =
    date === todayIst()
      ? Math.max(
          Date.now() - duration * 1000 - (10 + Math.max(0, 12 - token) * 15) * 60_000,
          Date.parse(`${date}T00:30:00+05:30`), // a seed just after midnight stays on today
        )
      : Date.parse(`${date}T09:30:00+05:30`) + token * 8 * 60_000;
  const arrived = new Date(start - (5 + ((token * 7) % 16)) * 60_000).toISOString();
  const started = new Date(start).toISOString();
  repos.db
    .prepare("UPDATE visit SET arrived_at = ?, started_at = ? WHERE id = ?")
    .run(arrived, started, v.id);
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

/**
 * Each feature's demo data (CH-10 to CH-15), run in this order after the core seed, inside the same
 * transaction (CH-09 scaffold). Each `seed(db)` deletes its own rows first, so it can run again.
 */
export const FEATURE_SEEDS: readonly { feature: string; seed: (db: Db) => void }[] = [
  { feature: "p4share", seed: seedP4share },
  { feature: "p4sources", seed: seedP4sources },
  { feature: "p2", seed: seedP2 },
  { feature: "p3", seed: seedP3 },
  { feature: "p1", seed: seedP1 },
  { feature: "p5", seed: seedP5 },
];

export function seedFeatures(db: Db): void {
  for (const f of FEATURE_SEEDS) f.seed(db);
}

export function seedIfEmpty(repos: Repos): boolean {
  const n = (repos.db.prepare("SELECT COUNT(*) AS n FROM patient").get() as { n: number }).n;
  if (n > 0) return false;
  seed(repos);
  return true;
}

/** Wipes and re-seeds in one transaction, so a failure never leaves a half-empty database (BUG-092). */
export function resetDemo(repos: Repos): void {
  repos.db.transaction(() => {
    repos.db.exec(
      "DELETE FROM nursing_task; DELETE FROM transcript_segment; DELETE FROM audit_event; DELETE FROM note; DELETE FROM visit; DELETE FROM patient; DELETE FROM idempotency;",
    );
    seed(repos);
  })();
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
    seedFeatures(repos.db);
  })();
}

/** Token the scripted tour uses: 14 (as in the story) when free today, else the first free token from 901. */
export const TOUR_TOKEN = 14;

/**
 * Prepares a judge tour without touching anyone else's data (BUG-064): no visit is deleted.
 * Returns the demo patient (so the tour never depends on lookup timing, BUG-015) and a free token.
 */
export function prepareTour(repos: Repos): { patient: Patient; tokenNo: number } | null {
  const patient = repos.patients.lookup({ phone: DEMO_PHONE, abha: null, name: null, age: null })[0];
  if (!patient) return null;
  const today = todayIst();
  let tokenNo = TOUR_TOKEN;
  if (repos.visits.byToken(today, tokenNo)) {
    tokenNo = 901;
    while (repos.visits.byToken(today, tokenNo)) tokenNo++;
  }
  return { patient, tokenNo };
}
