import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { migrations as p4share } from "./migrations/p4share.ts";
import { migrations as p4sources } from "./migrations/p4sources.ts";
import { migrations as p2 } from "./migrations/p2.ts";
import { migrations as p3 } from "./migrations/p3.ts";
import { migrations as p1 } from "./migrations/p1.ts";
import { migrations as p5 } from "./migrations/p5.ts";
import { migrations as orders } from "./migrations/orders.ts";
import { migrations as voice } from "./migrations/voice.ts";

export type Db = Database.Database;

/** The core schema, counted in SQLite's `user_version`. Append only: never edit a merged migration. */
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE patient (
    id TEXT PRIMARY KEY, mrn TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL, age_years INTEGER, sex TEXT CHECK (sex IN ('M','F','O')),
    phone TEXT, abha_number TEXT, preferred_language TEXT NOT NULL DEFAULT 'hi-IN',
    allergies_json TEXT NOT NULL DEFAULT '[]', chronic_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE INDEX patient_phone ON patient(phone);
  CREATE TABLE visit (
    id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patient(id),
    visit_date TEXT NOT NULL, token_no INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('waiting','in_consultation','done','no_show')),
    arrived_at TEXT, started_at TEXT, confirmed_at TEXT, duration_seconds INTEGER,
    consent_json TEXT, share_code TEXT UNIQUE, dispensed_at TEXT, teachback_at TEXT,
    UNIQUE (visit_date, token_no));
  CREATE INDEX visit_patient ON visit(patient_id);
  CREATE TABLE note (
    visit_id TEXT PRIMARY KEY REFERENCES visit(id),
    data_json TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
    locked INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL);
  CREATE TABLE transcript_segment (
    id TEXT PRIMARY KEY, visit_id TEXT NOT NULL, stage TEXT, speaker TEXT, lang TEXT,
    text TEXT NOT NULL, source TEXT, confidence REAL, at TEXT NOT NULL);
  CREATE TABLE nursing_task (
    id TEXT PRIMARY KEY, visit_id TEXT NOT NULL, order_id TEXT NOT NULL, summary TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending','done')), done_by TEXT, done_at TEXT,
    created_at TEXT NOT NULL, UNIQUE (visit_id, order_id));
  CREATE TABLE audit_event (
    id TEXT PRIMARY KEY, visit_id TEXT, actor TEXT, type TEXT NOT NULL,
    payload_json TEXT NOT NULL DEFAULT '{}', at TEXT NOT NULL);
  CREATE INDEX audit_visit ON audit_event(visit_id);
  CREATE TABLE idempotency (key TEXT PRIMARY KEY, response_json TEXT NOT NULL, at TEXT NOT NULL);
  `,
  // 2: a segment keeps its English meaning, so a reloaded transcript shows both lines.
  `ALTER TABLE transcript_segment ADD COLUMN english TEXT;`,
  // 3: a visit's transcript is read by visit, in time order.
  `CREATE INDEX IF NOT EXISTS segment_visit ON transcript_segment(visit_id, at);`,
  // 4: hospitals and doctors, phone accounts and their profiles, sessions, the record's own
  // items and dose check-ins. Every existing visit belongs to the default hospital from the env.
  `
  CREATE TABLE schema_migration (feature TEXT PRIMARY KEY, version INTEGER NOT NULL);
  CREATE TABLE hospital (id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'hospital',
    ownership TEXT NOT NULL DEFAULT 'private' CHECK (ownership IN ('private','public')),
    address TEXT, city TEXT, state TEXT, pincode TEXT, phone TEXT, lat REAL, lng REAL,
    department TEXT, pmjay_json TEXT NOT NULL DEFAULT '{}', demo INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
  CREATE TABLE doctor (id TEXT PRIMARY KEY, hospital_id TEXT NOT NULL REFERENCES hospital(id), name TEXT NOT NULL,
    qualification TEXT, specialty TEXT, reg_no TEXT, languages_json TEXT NOT NULL DEFAULT '[]',
    demo INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
  ALTER TABLE visit ADD COLUMN hospital_id TEXT NOT NULL DEFAULT 'h-default';
  ALTER TABLE visit ADD COLUMN doctor_id TEXT;
  ALTER TABLE visit ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;
  CREATE INDEX visit_hospital ON visit(hospital_id, visit_date);
  CREATE TABLE account (id TEXT PRIMARY KEY, phone TEXT UNIQUE NOT NULL, ui_language TEXT, created_at TEXT NOT NULL);
  CREATE TABLE account_patient (account_id TEXT NOT NULL REFERENCES account(id), patient_id TEXT NOT NULL REFERENCES patient(id),
    role TEXT NOT NULL CHECK (role IN ('self','family')), relation TEXT, consent_json TEXT,
    created_at TEXT NOT NULL, removed_at TEXT, PRIMARY KEY (account_id, patient_id));
  CREATE TABLE otp (phone TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
  CREATE TABLE session (id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('patient','doctor')),
    account_id TEXT, doctor_id TEXT, created_at TEXT NOT NULL, expires_at TEXT NOT NULL);
  CREATE TABLE record_item (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patient(id),
    kind TEXT NOT NULL CHECK (kind IN ('upload','recording','abha','guest_note')), title TEXT NOT NULL, item_date TEXT,
    source TEXT NOT NULL, author TEXT, file_path TEXT, mime TEXT, pages INTEGER, text TEXT, extract_json TEXT,
    extract_mode TEXT, hidden INTEGER NOT NULL DEFAULT 0, demo INTEGER NOT NULL DEFAULT 0, created_by TEXT,
    created_at TEXT NOT NULL);
  CREATE INDEX record_item_patient ON record_item(patient_id, item_date);
  CREATE TABLE checkin (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, visit_id TEXT, rx_item_id TEXT, medicine TEXT,
    due_at TEXT NOT NULL, answer TEXT NOT NULL CHECK (answer IN ('taken','not_taken','unsure')),
    method TEXT NOT NULL CHECK (method IN ('voice','tap')), by_account TEXT, feeling_json TEXT, created_at TEXT NOT NULL);
  CREATE INDEX checkin_patient ON checkin(patient_id, due_at);
  `,
];

/**
 * One feature's own migrations (`server/db/migrations/<feature>.ts`), counted by name in
 * `schema_migration`, so changes built in parallel never fight over `user_version`.
 */
type FeatureMigrations = { feature: string; migrations: readonly string[] };

/** Run after the core list, in this order. */
export const FEATURE_MIGRATIONS: readonly FeatureMigrations[] = [
  { feature: "p4share", migrations: p4share },
  { feature: "p4sources", migrations: p4sources },
  { feature: "p2", migrations: p2 },
  { feature: "p3", migrations: p3 },
  { feature: "p1", migrations: p1 },
  { feature: "p5", migrations: p5 },
  { feature: "orders", migrations: orders },
  { feature: "voice", migrations: voice },
];

export function openDb(dataDir: string, file = "dictora.db"): Db {
  let path = ":memory:";
  if (dataDir !== ":memory:") {
    mkdirSync(dataDir, { recursive: true });
    path = join(dataDir, file);
  }
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 3000");
  migrate(db);
  return db;
}

/**
 * Brings the schema up to date: the core migrations first, then each feature's list in order.
 * Every migration runs once, in its own transaction with its counter, so a failed one changes nothing.
 */
export function migrate(db: Db, features: readonly FeatureMigrations[] = FEATURE_MIGRATIONS): void {
  const current = db.pragma("user_version", { simple: true }) as number;
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[v]!);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
  const done = db.prepare("SELECT version FROM schema_migration WHERE feature = ?");
  const bump = db.prepare(
    "INSERT INTO schema_migration (feature, version) VALUES (?, ?) ON CONFLICT (feature) DO UPDATE SET version = excluded.version",
  );
  for (const f of features) {
    const ran = (done.get(f.feature) as { version: number } | undefined)?.version ?? 0;
    for (let v = ran; v < f.migrations.length; v++) {
      db.transaction(() => {
        db.exec(f.migrations[v]!);
        bump.run(f.feature, v + 1);
      })();
    }
  }
}
