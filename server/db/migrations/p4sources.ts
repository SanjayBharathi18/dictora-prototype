/**
 * CH-11 (record sources: uploads, recordings, ABHA (demo)): this feature's own schema. Owned by CH-11.
 *
 * Append one SQL string per migration; never edit, remove or reorder a merged one. Each string runs
 * once, in its own transaction, after the core migrations in `server/db/connection.ts`;
 * `schema_migration` row 'p4sources' counts how many have run. A foreign key to a core table (patient,
 * visit, account, hospital, doctor, …) uses `ON DELETE CASCADE`: a demo reset deletes the core rows
 * (CH-09 design, "Demo data").
 */
export const migrations: string[] = [];
