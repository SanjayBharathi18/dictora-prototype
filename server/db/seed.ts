import type { Repos } from "./repos.ts";
import { nowIso, todayIst } from "./repos.ts";
import type { Patient, PatientInput } from "../../shared/schemas/api.ts";
import { DEMO_PHONE } from "../../shared/demo/script.ts";
import type { Db } from "./connection.ts";
import { addDoneVisit, buildNote, daysAgo, type SeedDeps } from "./seed-helpers.ts";
import { hasPlatformSeed, seedPlatform } from "./seed-platform.ts";
import { seed as seedP4share } from "./seed-p4share.ts";
import { seed as seedP4sources } from "./seed-p4sources.ts";
import { seed as seedP2 } from "./seed-p2.ts";
import { seed as seedP3 } from "./seed-p3.ts";
import { seed as seedP1 } from "./seed-p1.ts";
import { seed as seedP5 } from "./seed-p5.ts";
import { seed as seedJourney } from "./seed-journey.ts";

export type { SeedDeps } from "./seed-helpers.ts";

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
  // Last: the knee journey (CH-16) reads every feature's start state.
  { feature: "journey", seed: seedJourney },
];

export function seedFeatures(db: Db): void {
  for (const f of FEATURE_SEEDS) f.seed(db);
}

/**
 * At boot, in demo mode. An empty database gets all the demo data. One that already holds Round 2 data
 * but not the platform seed (the hosted volume from before CH-09) gets the platform seed and every
 * feature seed once, in one transaction, without a change to its own rows. Says which it did.
 */
export function seedIfEmpty(d: SeedDeps): "all" | "platform" | null {
  const n = (d.db.prepare("SELECT COUNT(*) AS n FROM patient").get() as { n: number }).n;
  if (n === 0) {
    seed(d);
    return "all";
  }
  if (hasPlatformSeed(d.db)) return null;
  d.db.transaction(() => {
    seedPlatform(d);
    seedFeatures(d.db);
  })();
  return "platform";
}

/**
 * The core tables a reset empties, children before parents, so no delete breaks a foreign key. Sessions
 * stay: a demo account or doctor signed in before a reset has the same id after it. Feature tables
 * follow the rule in CH-09's design: their foreign keys to core tables cascade, and their seeds delete
 * their own rows first.
 */
const RESET_TABLES = [
  "checkin",
  "record_item",
  "account_patient",
  "otp",
  "account",
  "nursing_task",
  "transcript_segment",
  "audit_event",
  "note",
  "visit",
  "patient",
  "idempotency",
  "doctor",
  "hospital",
];

/** Wipes and re-seeds in one transaction, so a failure never leaves a half-empty database (BUG-092). */
export function resetDemo(d: SeedDeps): void {
  d.db.transaction(() => {
    d.db.exec(RESET_TABLES.map((t) => `DELETE FROM ${t};`).join(" "));
    seed(d);
  })();
}

/** All the demo data: the Round 2 patients and visits, then the platform (CH-09), then each feature. */
export function seed(d: SeedDeps): void {
  d.db.transaction(() => {
    seedRound2(d.repos);
    seedPlatform(d);
    seedFeatures(d.db);
  })();
}

/** The six Round 2 patients and their visits (docs/demo.md), at the default hospital. */
function seedRound2(repos: Repos): void {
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
