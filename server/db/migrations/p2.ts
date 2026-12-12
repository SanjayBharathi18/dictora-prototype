/**
 * CH-12 (P2 · talk to my prescription): this feature's own schema. Owned by CH-12.
 *
 * Append one SQL string per migration; never edit, remove or reorder a merged one. Each string runs
 * once, in its own transaction, after the core migrations in `server/db/connection.ts`;
 * `schema_migration` row 'p2' counts how many have run. A foreign key to a core table (patient,
 * visit, account, hospital, doctor, …) uses `ON DELETE CASCADE`: a demo reset deletes the core rows
 * (CH-09 design, "Demo data").
 */
export const migrations: string[] = [
  // 1: her thread with the assistant. One row per message: her question, the assistant's answer (with
  // its sources or a fixed phrase, C15), a forward to her doctor, the doctor's reply (English, the
  // translation she gets and its back-translation, C5), an emergency alert (one per doctor, C17) and
  // her daily feeling. Only the patient is a foreign key; the other ids are kept as text.
  `
  CREATE TABLE thread_message (
    id TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL REFERENCES patient(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('question','answer','forward','reply','alert','feeling')),
    parent_id TEXT, by_account TEXT, doctor_id TEXT, visit_id TEXT,
    lang TEXT NOT NULL, text TEXT NOT NULL, english TEXT, translated TEXT, back_translation TEXT,
    intent TEXT, mode TEXT, status TEXT,
    sources_json TEXT NOT NULL DEFAULT '[]', meta_json TEXT NOT NULL DEFAULT '{}',
    demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, seen_at TEXT);
  CREATE INDEX thread_patient ON thread_message(patient_id, created_at);
  CREATE INDEX thread_doctor ON thread_message(doctor_id, kind, status);
  `,
];
