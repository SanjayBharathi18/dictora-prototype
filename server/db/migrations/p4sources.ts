/**
 * CH-11 (record sources: uploads, recordings, ABHA (demo)): this feature's own schema. Owned by CH-11.
 *
 * Append one SQL string per migration; never edit, remove or reorder a merged one. Each string runs
 * once, in its own transaction, after the core migrations in `server/db/connection.ts`;
 * `schema_migration` row 'p4sources' counts how many have run.
 */
export const migrations: string[] = [];
