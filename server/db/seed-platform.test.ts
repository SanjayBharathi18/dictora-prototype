import { test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { loadConfig } from "../config.ts";
import { MIGRATIONS, migrate, openDb, type Db } from "./connection.ts";
import { createRepos } from "./repos.ts";
import { resetDemo, seedIfEmpty } from "./seed.ts";
import { daysAgo } from "./seed-helpers.ts";
import { createSessions } from "../auth/sessions.ts";
import { ConsultationNote } from "../../shared/schemas/note.ts";
import { DEMO_PHONE } from "../../shared/demo/script.ts";
import {
  BANYAN_TREE,
  DEMO_DESKS,
  KARTHIK,
  MEENAKSHI,
  MEENAKSHI_VISITS,
  VIKRAM,
} from "../../shared/demo/meenakshi.ts";

/* CH-09.T9: the platform seed (R7): hospitals, doctors, Meenakshi, Karthik and three GP visits. */

const cfg = () => loadConfig({ DATA_DIR: ":memory:", DEMO_MODE: "on" } as NodeJS.ProcessEnv);
const deps = (db: Db) => ({ cfg: cfg(), db, repos: createRepos(db) });
const one = <T>(db: Db, sql: string, ...args: unknown[]) => db.prepare(sql).get(...args) as T;
const n = (db: Db, sql: string, ...args: unknown[]) => one<{ n: number }>(db, sql, ...args).n;

test("CH-09.T9 seed: the hospitals and doctors of the story", () => {
  const db = openDb(":memory:");
  assert.equal(seedIfEmpty(deps(db)), "all");
  const banyan = one<Record<string, unknown>>(db, "SELECT * FROM hospital WHERE id = ?", BANYAN_TREE.id);
  assert.equal(banyan["name"], "Banyan Tree Orthopaedic Hospital");
  assert.equal(banyan["ownership"], "private");
  assert.equal(banyan["pincode"], "560041");
  assert.match(String(banyan["address"]), /Jayanagar, Bengaluru 560041/);
  assert.equal(banyan["demo"], 1);
  assert.deepEqual(JSON.parse(String(banyan["pmjay_json"])), {
    empanelled: ["orthopaedics"],
    pilotNoReferral: false,
    desk: "Arogya Mitra desk, ground floor",
    deskText: DEMO_DESKS.banyan,
  });
  const city = one<Record<string, unknown>>(db, "SELECT * FROM hospital WHERE id = 'h-default'");
  assert.equal(city["name"], "City District Hospital");
  assert.equal(city["ownership"], "public");
  assert.equal(city["city"], "Bengaluru");
  const vikram = one<Record<string, unknown>>(db, "SELECT * FROM doctor WHERE id = ?", VIKRAM.id);
  assert.equal(vikram["name"], "Dr Vikram Shetty");
  assert.equal(vikram["qualification"], "MS (Orthopaedics)");
  assert.equal(vikram["specialty"], "Orthopaedics");
  assert.equal(vikram["hospital_id"], "h-banyan");
  const ananya = one<Record<string, unknown>>(db, "SELECT * FROM doctor WHERE id = 'd-default'");
  assert.equal(ananya["name"], "Dr Ananya Rao");
  assert.equal(ananya["hospital_id"], "h-default");
});

test("CH-09.T9 seed: Meenakshi, her three confirmed GP visits, their notes and transcripts", () => {
  const db = openDb(":memory:");
  const d = deps(db);
  seedIfEmpty(d);
  const p = d.repos.patients.get(MEENAKSHI.patientId)!;
  assert.equal(p.name, "Meenakshi Sundaram");
  assert.equal(p.ageYears, 72);
  assert.equal(p.sex, "F");
  assert.equal(p.preferredLanguage, "ta-IN");
  assert.equal(p.phone, "9000000021");
  assert.deepEqual(p.allergies, ["Sulfa drugs (rash)"]);
  assert.deepEqual(p.chronic, ["Type 2 diabetes", "Hypertension"]);

  const visits = d.repos.visits.confirmedFor(p.id).sort((a, b) => a.visitDate.localeCompare(b.visitDate));
  assert.deepEqual(
    visits.map((v) => [v.id, v.visitDate, v.hospitalId, v.doctorId, v.status]),
    [
      ["v-meenakshi-1", daysAgo(120), "h-default", "d-default", "done"],
      ["v-meenakshi-2", daysAgo(90), "h-default", "d-default", "done"],
      ["v-meenakshi-3", daysAgo(60), "h-default", "d-default", "done"],
    ],
  );
  const rows: string[][] = [];
  for (const v of visits) {
    const stored = d.repos.notes.get(v.id)!;
    assert.equal(stored.locked, true);
    const note = ConsultationNote.parse(stored.note);
    const items = [
      ...note.diagnosis,
      ...note.plan.rx,
      ...note.plan.investigations,
      ...note.plan.advice,
      ...note.conversation,
      ...(note.plan.followUp ? [note.plan.followUp] : []),
      ...(note.plan.referral ? [note.plan.referral] : []),
    ];
    for (const item of items) {
      assert.ok(item.sourceText.trim(), `${v.id} ${item.id}: sourceText`);
      assert.equal(item.provenance, "doctor", `${v.id} ${item.id}`);
    }
    for (const rx of note.plan.rx) assert.equal(rx.readBack, "confirmed");
    rows.push(
      note.plan.rx.map((rx) =>
        [
          rx.generic,
          rx.strength,
          rx.frequency,
          rx.timing ?? "-",
          `${rx.durationValue} ${rx.durationUnit}`,
        ].join(" "),
      ),
    );
    // The conversation: she speaks Tamil (with the English), the doctor English.
    const lines = d.repos.segments.list(v.id);
    assert.ok(lines.length >= 6);
    for (const l of lines) {
      if (l.speaker === "patient") {
        assert.equal(l.lang, "ta-IN");
        assert.match(l.text, /[஀-௿]/, "Tamil script");
        assert.ok(l.english);
      } else assert.equal(l.lang, "en-IN");
    }
    assert.equal(d.repos.visits.get(v.id)!.consent?.language, "ta-IN");
  }
  assert.deepEqual(rows, [
    ["Paracetamol 650 mg SOS after_food 15 days", "Pantoprazole 40 mg OD before_food 14 days"],
    ["Amlodipine 5 mg OD - 30 days", "Metformin 500 mg BD after_food 30 days"],
    [
      "Metformin 500 mg BD after_food 3 months",
      "Amlodipine 5 mg OD - 3 months",
      "Paracetamol 650 mg SOS - 1 months",
    ],
  ]);
  const v2 = ConsultationNote.parse(d.repos.notes.get("v-meenakshi-2")!.note);
  assert.deepEqual([v2.findings.vitals.bpSystolic, v2.findings.vitals.bpDiastolic], [150, 90]);
  assert.deepEqual(
    v2.plan.investigations.map((i) => [i.name, i.category, i.specifics]),
    [["X-ray of both knees", "imaging", "standing"]],
  );
  const v3 = ConsultationNote.parse(d.repos.notes.get("v-meenakshi-3")!.note);
  assert.deepEqual(
    v3.diagnosis.map((x) => [x.text, x.kind]),
    [
      ["Primary osteoarthritis of the right knee, severe", "final"],
      ["Type 2 diabetes mellitus", "final"],
      ["Hypertension", "final"],
    ],
  );
  assert.deepEqual(
    v3.plan.investigations.map((i) => [i.name, i.category]),
    [["HbA1c", "lab"]],
  );
  assert.deepEqual(
    [v3.plan.referral?.to, v3.plan.referral?.reason],
    ["Orthopaedics", "for opinion on knee replacement"],
  );
  // The shared data is exactly what was stored.
  assert.deepEqual(
    MEENAKSHI_VISITS.map((v) => v.id),
    visits.map((v) => v.id),
  );
});

test("CH-09.T9 seed: her account and Karthik's, with family access after her recorded yes", () => {
  const db = openDb(":memory:");
  seedIfEmpty(deps(db));
  const links = db
    .prepare(
      "SELECT a.id, a.phone, a.ui_language, ap.role, ap.relation, ap.consent_json FROM account_patient ap JOIN account a ON a.id = ap.account_id WHERE ap.patient_id = ? ORDER BY ap.role DESC",
    )
    .all(MEENAKSHI.patientId) as Record<string, string | null>[];
  assert.deepEqual(
    links.map((l) => [l["id"], l["phone"], l["ui_language"], l["role"], l["relation"]]),
    [
      [MEENAKSHI.accountId, "9000000021", null, "self", null],
      [KARTHIK.accountId, "9000000022", "en-IN", "family", "son"],
    ],
  );
  const consent = JSON.parse(String(links[1]!["consent_json"]));
  assert.equal(consent.given, true);
  assert.equal(consent.by, MEENAKSHI.accountId);
  // Karthik has no patient of his own; the Round 2 patients are all still there.
  assert.equal(n(db, "SELECT COUNT(*) AS n FROM patient WHERE phone = '9000000022'"), 0);
  assert.equal(n(db, "SELECT COUNT(*) AS n FROM patient"), 7);
  assert.equal(n(db, "SELECT COUNT(*) AS n FROM patient WHERE phone = ?", DEMO_PHONE), 1);
});

test("CH-09.T9 reset: empties the core tables in order, seeds again with the same ids; sessions stay", () => {
  const db = openDb(":memory:");
  const d = deps(db);
  seedIfEmpty(d);
  const sessions = createSessions(db);
  const token = sessions.start("patient", { accountId: KARTHIK.accountId });
  // A feature table that follows the rule: its foreign key to a core table cascades.
  db.exec(
    "CREATE TABLE demo_feature (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patient(id) ON DELETE CASCADE)",
  );
  db.prepare("INSERT INTO demo_feature VALUES ('x', ?)").run(MEENAKSHI.patientId);
  const before = [
    "patient",
    "visit",
    "account",
    "account_patient",
    "hospital",
    "doctor",
    "transcript_segment",
  ].map((t) => n(db, `SELECT COUNT(*) AS n FROM ${t}`));
  resetDemo(d);
  const after = [
    "patient",
    "visit",
    "account",
    "account_patient",
    "hospital",
    "doctor",
    "transcript_segment",
  ].map((t) => n(db, `SELECT COUNT(*) AS n FROM ${t}`));
  assert.deepEqual(after, before);
  assert.equal(n(db, "SELECT COUNT(*) AS n FROM demo_feature"), 0, "cascaded");
  assert.ok(d.repos.patients.get(MEENAKSHI.patientId));
  assert.equal(sessions.get(token, "patient")?.accountId, KARTHIK.accountId);
  assert.ok(
    one(db, "SELECT id FROM account WHERE id = ?", KARTHIK.accountId),
    "his account is back, same id",
  );
});

test("CH-09.T9 boot: an older database with Round 2 data gets the platform seed once, its rows untouched", () => {
  // The hosted volume: a database at user_version 3, with its own patients and visits.
  const db = new Database(":memory:");
  db.pragma("foreign_keys = ON");
  for (const sql of MIGRATIONS.slice(0, 3)) db.exec(sql);
  db.pragma("user_version = 3");
  const t = new Date().toISOString();
  db.prepare(
    "INSERT INTO patient (id, mrn, name, phone, created_at, updated_at) VALUES ('p-old', 'DT-000009', 'Old Patient', '9000000099', ?, ?)",
  ).run(t, t);
  // Her first visit's day and token are taken already: the seed takes the next free token.
  db.prepare(
    "INSERT INTO visit (id, patient_id, visit_date, token_no, status) VALUES ('v-old', 'p-old', ?, 6, 'done')",
  ).run(daysAgo(120));
  db.prepare("INSERT INTO note (visit_id, data_json, updated_at) VALUES ('v-old', '{}', ?)").run(t);
  migrate(db);
  const d = deps(db);
  const old = () => [
    one(db, "SELECT * FROM patient WHERE id = 'p-old'"),
    one(db, "SELECT * FROM visit WHERE id = 'v-old'"),
    one(db, "SELECT * FROM note WHERE visit_id = 'v-old'"),
  ];
  const was = JSON.stringify(old());

  assert.equal(seedIfEmpty(d), "platform");
  assert.equal(JSON.stringify(old()), was);
  assert.ok(d.repos.patients.get(MEENAKSHI.patientId));
  assert.equal(d.repos.visits.get("v-meenakshi-1")!.tokenNo, 7);
  assert.equal(n(db, "SELECT COUNT(*) AS n FROM hospital WHERE id IN ('h-default', 'h-banyan')"), 2);
  assert.equal(n(db, "SELECT COUNT(*) AS n FROM account"), 2);
  // The Round 2 seed did not run on top of its data.
  assert.equal(n(db, "SELECT COUNT(*) AS n FROM patient"), 2);
  const counts = () =>
    n(db, "SELECT COUNT(*) AS n FROM visit") + n(db, "SELECT COUNT(*) AS n FROM account_patient");
  const c = counts();
  assert.equal(seedIfEmpty(d), null, "once");
  assert.equal(counts(), c);
});
