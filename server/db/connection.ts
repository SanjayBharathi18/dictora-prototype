import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

export type Db = Database.Database;

const MIGRATIONS: string[] = [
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
  // 2: a segment keeps its English meaning, so a reloaded transcript shows both lines (BUG-022).
  `ALTER TABLE transcript_segment ADD COLUMN english TEXT;`,
  // 3: a visit's transcript is read by visit, in time order (BUG-101).
  `CREATE INDEX IF NOT EXISTS segment_visit ON transcript_segment(visit_id, at);`,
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

function migrate(db: Db): void {
  const current = db.pragma("user_version", { simple: true }) as number;
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[v]!);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
}
