/**
 * CH-10 (P4 · share and the next-doctor brief): this feature's own schema. Owned by CH-10.
 *
 * Append one SQL string per migration; never edit, remove or reorder a merged one. Each string runs
 * once, in its own transaction, after the core migrations in `server/db/connection.ts`;
 * `schema_migration` row 'p4share' counts how many have run.
 */
export const migrations: string[] = [];
