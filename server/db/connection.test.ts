import { test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { FEATURE_MIGRATIONS, MIGRATIONS, migrate, openDb, type Db } from "./connection.ts";
import { createRepos } from "./repos.ts";

/* Core migration 4 and the named feature-migration runner. */

const columns = (db: Db, table: string) =>
  (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
const tables = (db: Db) =>
  (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map(
    (t) => t.name,
  );

test("a fresh database gets the platform tables", () => {
  const db = openDb(":memory:");
  assert.equal(db.pragma("user_version", { simple: true }), MIGRATIONS.length);
  for (const t of [
    "schema_migration",
    "hospital",
    "doctor",
    "account",
    "account_patient",
    "otp",
    "session",
    "record_item",
    "checkin",
  ])
    assert.ok(tables(db).includes(t), t);
  for (const c of ["hospital_id", "doctor_id", "hidden"]) assert.ok(columns(db, "visit").includes(c), c);
  // Every feature list is empty until its change appends to it.
  assert.deepEqual(
    FEATURE_MIGRATIONS.map((f) => f.feature),
    ["p4share", "p4sources", "p2", "p3", "p1", "p5", "orders", "voice"],
  );
});

test("a database already at user_version 3 migrates, and its visits join the default hospital", () => {
  const db = new Database(":memory:");
  db.pragma("foreign_keys = ON");
  for (const sql of MIGRATIONS.slice(0, 3)) db.exec(sql);
  db.pragma("user_version = 3");
  const t = new Date().toISOString();
  db.prepare(
    "INSERT INTO patient (id, mrn, name, created_at, updated_at) VALUES ('p1', 'DT-000001', 'Old Patient', ?, ?)",
  ).run(t, t);
  db.prepare(
    "INSERT INTO visit (id, patient_id, visit_date, token_no, status) VALUES ('v1', 'p1', '2026-12-01', 7, 'done')",
  ).run();

  migrate(db);
  assert.equal(db.pragma("user_version", { simple: true }), MIGRATIONS.length);
  const v = db.prepare("SELECT hospital_id, doctor_id, hidden FROM visit WHERE id = 'v1'").get();
  assert.deepEqual({ ...(v as object) }, { hospital_id: "h-default", doctor_id: null, hidden: 0 });
  // Running again changes nothing.
  migrate(db);
  assert.equal(db.pragma("user_version", { simple: true }), MIGRATIONS.length);
});

test("each feature's list runs once, by name; a failed migration leaves its count alone", () => {
  const db = openDb(":memory:");
  const one = [{ feature: "demo", migrations: ["CREATE TABLE demo_a (x TEXT)"] }];
  migrate(db, one);
  migrate(db, one); // would fail with "table demo_a already exists" if it ran twice
  const count = () =>
    (db.prepare("SELECT version FROM schema_migration WHERE feature = 'demo'").get() as { version: number })
      .version;
  assert.equal(count(), 1);

  // A feature appends: only the new one runs. Another feature has its own count.
  migrate(db, [
    { feature: "demo", migrations: ["CREATE TABLE demo_a (x TEXT)", "CREATE TABLE demo_b (y TEXT)"] },
    { feature: "other", migrations: ["CREATE TABLE other_a (z TEXT)"] },
  ]);
  assert.equal(count(), 2);
  assert.ok(tables(db).includes("demo_b") && tables(db).includes("other_a"));

  const broken = [
    {
      feature: "demo",
      migrations: [
        "CREATE TABLE demo_a (x TEXT)",
        "CREATE TABLE demo_b (y TEXT)",
        "CREATE TABLE demo_c (z TEXT); INSERT INTO no_such_table VALUES (1);",
      ],
    },
  ];
  assert.throws(() => migrate(db, broken), /no such table/);
  assert.equal(count(), 2);
  assert.ok(!tables(db).includes("demo_c"), "the failed migration was rolled back whole");
});

test("a transcript line keeps a companion's relation; the others have none", () => {
  const db = openDb(":memory:");
  const repos = createRepos(db);
  const cols = db.prepare("PRAGMA table_info(transcript_segment)").all() as { name: string }[];
  assert.ok(cols.some((c) => c.name === "label"));
  const line = {
    stage: "talk",
    lang: "ta-IN",
    source: "cloud" as const,
    confidence: null,
    at: "2026-12-13T05:00:00Z",
  };
  repos.segments.add("v-companion", { ...line, speaker: "companion", label: "Father", text: "அவளுக்கு ஜுரம்" });
  repos.segments.add("v-companion", { ...line, speaker: "doctor", label: "Father", text: "Since when?" });
  const [a, b] = repos.segments.list("v-companion");
  assert.equal(a!.speaker, "companion");
  assert.equal(a!.label, "Father");
  assert.equal(b!.label, null, "only a companion carries a relation");
});
