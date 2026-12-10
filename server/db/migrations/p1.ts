/**
 * CH-14 (P1 · my medicines nearby): this feature's own schema. Owned by CH-14.
 *
 * Append one SQL string per migration; never edit, remove or reorder a merged one. Each string runs
 * once, in its own transaction, after the core migrations in `server/db/connection.ts`;
 * `schema_migration` row 'p1' counts how many have run.
 */
export const migrations: string[] = [];
