import type { Db } from "./connection.ts";
import { nowIso } from "./repos.ts";
import { addDoneVisit, daysAgo, freeToken, type SeedDeps } from "./seed-helpers.ts";
import { ensureDefaults } from "../platform/hospitals.ts";
import { refreshFlags } from "../../shared/clinical/stage-patch.ts";
import { ConsultationNote } from "../../shared/schemas/note.ts";
import {
  BANYAN_TREE,
  CITY_DISTRICT_PLACE,
  GP,
  KARTHIK,
  MEENAKSHI,
  MEENAKSHI_PATIENT,
  MEENAKSHI_VISITS,
  VIKRAM,
} from "../../shared/demo/meenakshi.ts";

/** The platform seed is in this database when its first row, Banyan Tree hospital, is. */
export function hasPlatformSeed(db: Db): boolean {
  return Boolean(db.prepare("SELECT 1 FROM hospital WHERE id = ?").get(BANYAN_TREE.id));
}

/** An account for a demo phone: the fixed id when the number is new, else the account it already has. */
function demoAccount(db: Db, id: string, phone: string, uiLanguage: string | null, at: string): string {
  db.prepare(
    "INSERT INTO account (id, phone, ui_language, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (phone) DO NOTHING",
  ).run(id, phone, uiLanguage, at);
  return (db.prepare("SELECT id FROM account WHERE phone = ?").get(phone) as { id: string }).id;
}

/**
 * The platform demo data (CH-09.R7, `shared/demo/meenakshi.ts`): City District Hospital and Dr Ananya
 * Rao from the env (`h-default`, `d-default`), Banyan Tree Orthopaedic Hospital and Dr Vikram Shetty,
 * Meenakshi Sundaram with three confirmed visits (notes and Tamil–English transcripts), her account
 * and her son Karthik's, with family access after her recorded yes. Every row is fictional and marked
 * demo. It adds rows and changes none of the Round 2 ones; run inside the caller's transaction.
 */
export function seedPlatform(d: SeedDeps): void {
  const { db, repos } = d;
  const at = nowIso();
  ensureDefaults(db, d.cfg);
  db.prepare(
    "UPDATE hospital SET city = ?, state = ?, pincode = ?, lat = ?, lng = ? WHERE id = ? AND city IS NULL",
  ).run(
    CITY_DISTRICT_PLACE.city,
    CITY_DISTRICT_PLACE.state,
    CITY_DISTRICT_PLACE.pincode,
    CITY_DISTRICT_PLACE.lat,
    CITY_DISTRICT_PLACE.lng,
    GP.hospitalId,
  );
  const b = BANYAN_TREE;
  db.prepare(
    `INSERT INTO hospital (id, name, kind, ownership, address, city, state, pincode, phone, lat, lng, department, pmjay_json, demo, created_at)
     VALUES (?, ?, 'hospital', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?) ON CONFLICT (id) DO NOTHING`,
  ).run(
    b.id,
    b.name,
    b.ownership,
    b.address,
    b.city,
    b.state,
    b.pincode,
    b.phone,
    b.lat,
    b.lng,
    b.department,
    JSON.stringify(b.pmjay),
    at,
  );
  const v = VIKRAM;
  db.prepare(
    `INSERT INTO doctor (id, hospital_id, name, qualification, specialty, reg_no, languages_json, demo, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?) ON CONFLICT (id) DO NOTHING`,
  ).run(v.id, v.hospitalId, v.name, v.qualification, v.specialty, v.regNo, JSON.stringify(v.languages), at);

  if (!repos.patients.get(MEENAKSHI.patientId)) {
    repos.patients.create(MEENAKSHI_PATIENT, MEENAKSHI.patientId);
    for (const visit of MEENAKSHI_VISITS) {
      const date = daysAgo(visit.daysAgo);
      // The schema checks the note; the flags are worked out as the consult page would.
      const note = refreshFlags(ConsultationNote.parse(visit.note), {
        allergies: MEENAKSHI_PATIENT.allergies,
      });
      const { startedAt } = addDoneVisit(
        repos,
        MEENAKSHI.patientId,
        date,
        freeToken(repos, date, visit.token),
        visit.durationSec,
        note,
        {
          id: visit.id,
          hospitalId: GP.hospitalId,
          doctorId: GP.doctorId,
          consent: { language: "ta-IN", transcript: "ஆமாம்" },
        },
      );
      repos.segments.addMany(
        visit.id,
        visit.transcript.map((l) => ({
          stage: l.stage,
          speaker: l.speaker,
          lang: l.lang,
          text: l.text,
          english: l.english,
          source: "scripted" as const,
          confidence: null,
          at: new Date(Date.parse(startedAt) + l.atSec * 1000).toISOString(),
        })),
      );
    }
  }

  const her = demoAccount(db, MEENAKSHI.accountId, MEENAKSHI.phone, null, at);
  const son = demoAccount(db, KARTHIK.accountId, KARTHIK.phone, KARTHIK.uiLanguage, at);
  db.prepare(
    `INSERT INTO account_patient (account_id, patient_id, role, created_at) VALUES (?, ?, 'self', ?)
     ON CONFLICT (account_id, patient_id) DO NOTHING`,
  ).run(her, MEENAKSHI.patientId, at);
  db.prepare(
    `INSERT INTO account_patient (account_id, patient_id, role, relation, consent_json, created_at)
     VALUES (?, ?, 'family', ?, ?, ?) ON CONFLICT (account_id, patient_id) DO NOTHING`,
  ).run(
    son,
    MEENAKSHI.patientId,
    KARTHIK.relation,
    JSON.stringify({ ...KARTHIK.consent, at, by: her, seeded: true }),
    at,
  );
  repos.audit.add(null, "seed", { at, platform: true }, "system");
}
