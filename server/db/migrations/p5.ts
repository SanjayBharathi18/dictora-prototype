/**
 * CH-15 (P5 · patients like this one): this feature's own schema. Owned by CH-15.
 *
 * Append one SQL string per migration; never edit, remove or reorder a merged one. Each string runs
 * once, in its own transaction, after the core migrations in `server/db/connection.ts`;
 * `schema_migration` row 'p5' counts how many have run.
 */
export const migrations: string[] = [];
