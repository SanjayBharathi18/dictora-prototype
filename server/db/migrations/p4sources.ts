/**
 * CH-11 (record sources: uploads, recordings, ABHA (demo)): this feature's own schema. Owned by CH-11.
 *
 * Append one SQL string per migration; never edit, remove or reorder a merged one. Each string runs
 * once, in its own transaction, after the core migrations in `server/db/connection.ts`;
 * `schema_migration` row 'p4sources' counts how many have run. A foreign key to a core table (patient,
 * visit, account, hospital, doctor, …) uses `ON DELETE CASCADE`: a demo reset deletes the core rows
 * (CH-09 design, "Demo data").
 *
 * The items themselves are core `record_item` rows (kind upload, recording, abha). These tables hold
 * only what an item can't: the demo ABHA link (the last 4 digits only, never the number) and each
 * recording's consent and progress (never audio).
 */
export const migrations: string[] = [
  // 1: the demo ABHA link, and one row per recording of a visit.
  `
  CREATE TABLE abha_link (
    patient_id TEXT PRIMARY KEY REFERENCES patient(id) ON DELETE CASCADE,
    abha_masked TEXT NOT NULL,
    linked_by TEXT,
    demo INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL);
  CREATE TABLE recording_session (
    id TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL REFERENCES patient(id) ON DELETE CASCADE,
    item_id TEXT NOT NULL UNIQUE REFERENCES record_item(id) ON DELETE CASCADE,
    doctor_ok TEXT NOT NULL,
    consent_method TEXT NOT NULL CHECK (consent_method IN ('voice','tap')),
    consent_transcript TEXT,
    consent_language TEXT NOT NULL,
    by_account TEXT NOT NULL,
    language TEXT NOT NULL,
    stt TEXT NOT NULL,
    doctor TEXT,
    place TEXT,
    status TEXT NOT NULL CHECK (status IN ('recording','done')),
    last_seq INTEGER NOT NULL DEFAULT 0,
    line_count INTEGER NOT NULL DEFAULT 0,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    duration_sec INTEGER);
  CREATE INDEX recording_session_patient ON recording_session(patient_id, status);
  `,
];
