/**
 * P5 · patients like this one: this feature's own schema.
 *
 * Append one SQL string per migration; never edit, remove or reorder a merged one. Each string runs
 * once, in its own transaction, after the core migrations in `server/db/connection.ts`;
 * `schema_migration` row 'p5' counts how many have run. A foreign key to a core table (patient,
 * visit, account, hospital, doctor, …) uses `ON DELETE CASCADE`: a demo reset deletes the core rows.
 *
 * 1. `outcome_case`: de-identified past cases that opted in (synthetic in the demo). No name, date, doctor,
 *    free text or medicine: an age band, coded features and progress on a fixed scale only.
 *    `p5_notice`: her one-time answer to "may your record be compared?", with who and how. Her app no
 *    longer asks it (P5 is for doctors only); the rows stay, and a stored no still hides the doctor's panel.
 */
export const migrations: string[] = [
  `CREATE TABLE outcome_case (
     id TEXT PRIMARY KEY,
     hospital_id TEXT NOT NULL REFERENCES hospital(id) ON DELETE CASCADE,
     procedure TEXT NOT NULL,
     dx_group TEXT NOT NULL,
     age_band TEXT NOT NULL CHECK (age_band IN ('0-17','18-29','30-39','40-49','50-59','60-69','70+')),
     sex TEXT NOT NULL CHECK (sex IN ('F','M','O')),
     side TEXT NOT NULL CHECK (side IN ('right','left','both')),
     features_json TEXT NOT NULL DEFAULT '{}',
     progress_json TEXT NOT NULL DEFAULT '[]',
     months_since INTEGER NOT NULL CHECK (months_since >= 0),
     sensitive INTEGER NOT NULL DEFAULT 0,
     consent INTEGER NOT NULL DEFAULT 0,
     demo INTEGER NOT NULL DEFAULT 1,
     created_at TEXT NOT NULL);
   CREATE INDEX outcome_case_match ON outcome_case(hospital_id, procedure);
   CREATE TABLE p5_notice (
     patient_id TEXT PRIMARY KEY REFERENCES patient(id) ON DELETE CASCADE,
     version INTEGER NOT NULL,
     answer TEXT NOT NULL CHECK (answer IN ('yes','no')),
     method TEXT NOT NULL CHECK (method IN ('voice','tap')),
     heard TEXT,
     language TEXT NOT NULL,
     by_account TEXT,
     answered_at TEXT NOT NULL);`,
];
