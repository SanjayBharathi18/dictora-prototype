/**
 * CH-10 (P4 · share and the next-doctor brief): this feature's own schema. Owned by CH-10.
 *
 * Append one SQL string per migration; never edit, remove or reorder a merged one. Each string runs
 * once, in its own transaction, after the core migrations in `server/db/connection.ts`;
 * `schema_migration` row 'p4share' counts how many have run. A foreign key to a core table (patient,
 * visit, account, hospital, doctor, …) uses `ON DELETE CASCADE`: a demo reset deletes the core rows
 * (CH-09 design, "Demo data").
 */
export const migrations: string[] = [
  // 1: shares (only hashes of the token, the code and the doctor's access id), what the doctor opened, and
  // the live extraction of each visit's stopped medicines and watch-fors, per note version.
  `
  CREATE TABLE share (
    id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patient(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('open','claimed','approved','declined','revoked','expired')),
    token_hash TEXT NOT NULL UNIQUE, code_hash TEXT NOT NULL, claim_until TEXT NOT NULL, created_by TEXT NOT NULL,
    claimer_kind TEXT CHECK (claimer_kind IN ('doctor','guest')), claimer_doctor_id TEXT, claimer_hospital_id TEXT,
    claimer_name TEXT, claimer_hospital TEXT, access_hash TEXT UNIQUE, claimed_at TEXT, decided_at TEXT,
    consent_json TEXT, expires_at TEXT, revoked_at TEXT, created_at TEXT NOT NULL);
  CREATE INDEX share_patient ON share(patient_id, created_at);
  CREATE INDEX share_code ON share(code_hash, created_at);
  CREATE TABLE share_view (
    id TEXT PRIMARY KEY, share_id TEXT NOT NULL REFERENCES share(id) ON DELETE CASCADE,
    what TEXT NOT NULL, target_id TEXT, at TEXT NOT NULL);
  CREATE INDEX share_view_share ON share_view(share_id, at);
  CREATE TABLE visit_extract (
    visit_id TEXT NOT NULL REFERENCES visit(id) ON DELETE CASCADE, note_version INTEGER NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('live','failed')), items_json TEXT NOT NULL, created_at TEXT NOT NULL,
    PRIMARY KEY (visit_id, note_version));
  `,
];
