/**
 * CH-13 (P3 · is it covered here): this feature's own schema. Owned by CH-13.
 *
 * Append one SQL string per migration; never edit, remove or reorder a merged one. Each string runs
 * once, in its own transaction, after the core migrations in `server/db/connection.ts`;
 * `schema_migration` row 'p3' counts how many have run. A foreign key to a core table (patient,
 * visit, account, hospital, doctor, …) uses `ON DELETE CASCADE`: a demo reset deletes the core rows
 * (CH-09 design, "Demo data").
 */
export const migrations: string[] = [
  // 1 (CH-13): her PM-JAY card, one per patient. Only the last 4 characters of the number are kept; the
  // photo and the full number never are. `by_account` has no foreign key: the card is hers, whoever saved
  // it. And the curated packages, a rate only where a source gives one, each with its tag, link and date.
  `
  CREATE TABLE patient_cover (
    patient_id TEXT PRIMARY KEY REFERENCES patient(id) ON DELETE CASCADE,
    scheme TEXT NOT NULL CHECK (scheme IN ('pmjay','vay_vandana','abark','none')),
    card_last4 TEXT CHECK (card_last4 IS NULL OR length(card_last4) = 4),
    name_on_card TEXT,
    method TEXT NOT NULL CHECK (method IN ('photo','voice','tap','demo_card')),
    read_mode TEXT NOT NULL CHECK (read_mode IN ('live','rules','demo','none')),
    demo INTEGER NOT NULL DEFAULT 0,
    by_account TEXT,
    confirm_method TEXT NOT NULL CHECK (confirm_method IN ('voice','tap')),
    confirmed_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL);
  CREATE TABLE pmjay_package (
    id TEXT PRIMARY KEY,
    procedure_id TEXT NOT NULL,
    scheme TEXT NOT NULL,
    state TEXT NOT NULL,
    rate_inr INTEGER,
    tag TEXT NOT NULL CHECK (tag IN ('P','N')),
    source TEXT NOT NULL,
    source_url TEXT NOT NULL,
    as_of TEXT NOT NULL,
    fact_id TEXT NOT NULL);
  CREATE INDEX pmjay_package_procedure ON pmjay_package(procedure_id);
  `,
];
