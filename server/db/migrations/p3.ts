/**
 * CH-13 (P3 · is it covered here): this feature's own schema. Owned by CH-13.
 *
 * Append one SQL string per migration; never edit, remove or reorder a merged one. Each string runs
 * once, in its own transaction, after the core migrations in `server/db/connection.ts`;
 * `schema_migration` row 'p3' counts how many have run.
 */
export const migrations: string[] = [];
