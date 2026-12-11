/**
 * CH-14 (P1 · my medicines nearby): this feature's own schema. Owned by CH-14.
 *
 * Append one SQL string per migration; never edit, remove or reorder a merged one. Each string runs
 * once, in its own transaction, after the core migrations in `server/db/connection.ts`;
 * `schema_migration` row 'p1' counts how many have run. A foreign key to a core table (patient,
 * visit, account, hospital, doctor, …) uses `ON DELETE CASCADE`: a demo reset deletes the core rows
 * (CH-09 design, "Demo data").
 *
 * 1. Reference data (server/nearby/data: pincode centres, places, prices), demo stock per place and
 *    product, and her home pincode.
 */
export const migrations: string[] = [
  `
  CREATE TABLE pincode (pincode TEXT PRIMARY KEY, lat REAL NOT NULL, lng REAL NOT NULL, area TEXT,
    osm_locality TEXT, grp TEXT, source TEXT NOT NULL, source_ref TEXT, area_source_ref TEXT, osm_ref TEXT, note TEXT);
  CREATE TABLE pharmacy (id TEXT PRIMARY KEY, name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('pharmacy','jan_aushadhi','hospital')), lat REAL NOT NULL, lng REAL NOT NULL,
    address TEXT, pincode TEXT, phone TEXT, opening_hours TEXT, source TEXT NOT NULL, source_ref TEXT,
    store_code TEXT, hospital_id TEXT REFERENCES hospital(id) ON DELETE CASCADE, demo INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE pharmacy_stock (pharmacy_id TEXT NOT NULL REFERENCES pharmacy(id) ON DELETE CASCADE,
    item_key TEXT NOT NULL, in_stock INTEGER NOT NULL CHECK (in_stock IN (0,1)), demo INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL, PRIMARY KEY (pharmacy_id, item_key));
  CREATE TABLE medicine_price (id INTEGER PRIMARY KEY, item_key TEXT NOT NULL, generic TEXT NOT NULL,
    strength TEXT NOT NULL, form TEXT NOT NULL, pack TEXT NOT NULL, pack_units INTEGER NOT NULL, mrp_inr REAL NOT NULL,
    per_unit_inr REAL NOT NULL,
    price_type TEXT NOT NULL CHECK (price_type IN ('jan_aushadhi_mrp','nppa_ceiling','brand_mrp')),
    brand TEXT, manufacturer TEXT, product_name TEXT NOT NULL, source TEXT NOT NULL, source_url TEXT NOT NULL,
    as_of TEXT NOT NULL, source_date TEXT, notes TEXT);
  CREATE INDEX medicine_price_key ON medicine_price(item_key);
  CREATE TABLE patient_home (patient_id TEXT PRIMARY KEY REFERENCES patient(id) ON DELETE CASCADE,
    pincode TEXT NOT NULL, method TEXT NOT NULL CHECK (method IN ('voice','typed','seed')), set_by TEXT,
    updated_at TEXT NOT NULL);
  `,
];
