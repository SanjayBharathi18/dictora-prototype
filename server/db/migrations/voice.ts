/**
 * Voice, who said it: this feature's own schema.
 *
 * Append one SQL string per migration; never edit, remove or reorder a merged one. `schema_migration`
 * row 'voice' counts how many have run.
 *
 * 1. `transcript_segment.label`: a companion's relation to the patient, as heard ("Father"). The speaker
 *    column was already free text, so "companion" needs no change.
 */
export const migrations: string[] = [`ALTER TABLE transcript_segment ADD COLUMN label TEXT;`];
