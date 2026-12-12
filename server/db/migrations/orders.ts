/**
 * CH-18 (patient → pharmacy orders): this feature's own schema. Owned by CH-18.
 *
 * Append one SQL string per migration; never edit, remove or reorder a merged one. `schema_migration`
 * row 'orders' counts how many have run. The foreign keys cascade, so a demo reset clears the orders.
 *
 * 1. `rx_order`: one confirmed prescription (a visit) a patient sent to one pharmacy. `missing_json` holds the ids
 *    of the prescription rows the pharmacy does not have; the pharmacy never offers a substitute.
 */
export const migrations: string[] = [
  `CREATE TABLE rx_order (
     id TEXT PRIMARY KEY,
     visit_id TEXT NOT NULL REFERENCES visit(id) ON DELETE CASCADE,
     patient_id TEXT NOT NULL REFERENCES patient(id) ON DELETE CASCADE,
     pharmacy_id TEXT NOT NULL,
     pharmacy_name TEXT NOT NULL,
     status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','accepted','ready','collected','declined')),
     missing_json TEXT NOT NULL DEFAULT '[]',
     note TEXT NOT NULL DEFAULT '',
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL);
   CREATE INDEX rx_order_patient ON rx_order(patient_id, created_at);
   CREATE INDEX rx_order_visit ON rx_order(visit_id);`,
];
