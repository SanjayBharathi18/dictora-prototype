/**
 * Record sources, uploads and ABHA (demo): this feature's own schema.
 *
 * Append one SQL string per migration; never edit, remove or reorder a merged one. Each string runs
 * once, in its own transaction, after the core migrations in `server/db/connection.ts`;
 * `schema_migration` row 'p4sources' counts how many have run. A foreign key to a core table (patient,
 * visit, account, hospital, doctor, …) uses `ON DELETE CASCADE`: a demo reset deletes the core rows.
 *
 * The items themselves are core `record_item` rows (kind upload, abha). This table holds only what an item
 * can't: the demo ABHA link (the last 4 digits only, never the number).
 */
export const migrations: string[] = [
  // 1: the demo ABHA link.
  `
  CREATE TABLE abha_link (
    patient_id TEXT PRIMARY KEY REFERENCES patient(id) ON DELETE CASCADE,
    abha_masked TEXT NOT NULL,
    linked_by TEXT,
    demo INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL);
  `,
];
