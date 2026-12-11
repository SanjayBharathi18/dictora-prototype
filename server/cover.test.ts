import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "./config.ts";
import { openDb } from "./db/connection.ts";
import { createRepos, nowIso } from "./db/repos.ts";
import { resetDemo, seedFeatures, seedIfEmpty } from "./db/seed.ts";
import { loadPrompts } from "./ai/prompts.ts";
import { createApp } from "./app.ts";
import type { LlmCall } from "./ai/llm.ts";
import { packages, shippedPackages } from "./cover/packages.ts";
import { BANYAN_PMJAY, CITY_DISTRICT_PMJAY } from "./db/seed-p3.ts";
import { HospitalPmjay } from "../shared/schemas/cover.ts";
import { FACTS } from "../shared/cover/pmjay-facts.ts";
import { PROCEDURES } from "../shared/record/procedures.ts";
import { BANYAN_TREE, MEENAKSHI } from "../shared/demo/meenakshi.ts";

/** CH-13: P3, "Is it covered here?": the seed, the routes and the doctor panel's server side. */
function setup(env: Record<string, string> = {}, llm: LlmCall | null = null) {
  const cfg = loadConfig({ DATA_DIR: ":memory:", DEMO_MODE: "on", ...env } as NodeJS.ProcessEnv);
  const db = openDb(":memory:");
  const repos = createRepos(db);
  seedIfEmpty({ cfg, db, repos });
  const deps = { cfg, db, repos, llm, speech: null, prompts: loadPrompts() };
  const app = createApp(deps, { distDir: "__none__", ready: () => true });
  return { cfg, db, repos, deps, app };
}

const pmjayOf = (db: ReturnType<typeof openDb>, id: string) =>
  HospitalPmjay.parse(
    JSON.parse(
      (db.prepare("SELECT pmjay_json FROM hospital WHERE id = ?").get(id) as { pmjay_json: string })
        .pmjay_json,
    ),
  );

const coverRows = (db: ReturnType<typeof openDb>) =>
  (db.prepare("SELECT COUNT(*) AS n FROM patient_cover").get() as { n: number }).n;

/** A saved card, as the route will write it. */
const saveCard = (db: ReturnType<typeof openDb>, patientId: string) => {
  const at = nowIso();
  db.prepare(
    `INSERT INTO patient_cover (patient_id, scheme, card_last4, name_on_card, method, read_mode, demo, by_account,
       confirm_method, confirmed_at, created_at, updated_at)
     VALUES (?, 'vay_vandana', '4821', 'Meenakshi Sundaram', 'demo_card', 'demo', 1, NULL, 'tap', ?, ?, ?)`,
  ).run(patientId, at, at, at);
};

test("CH-13.T2 seed: both packages, both hospitals' PM-JAY data, and no card for Meenakshi", () => {
  const s = setup();
  const rows = packages(s.db);
  assert.deepEqual(
    rows.map((p) => [p.id, p.procedureId, p.rateInr, p.tag]),
    [
      ["ka-thr", "thr", 100000, "N"],
      ["ka-tkr", "tkr", 65000, "N"],
    ],
  );
  const known = new Set<string>(PROCEDURES.map((p) => p.id));
  for (const p of rows) {
    assert.ok(known.has(p.procedureId), p.id);
    const f = FACTS.find((x) => x.id === p.factId);
    assert.ok(f, `${p.id}: its fact exists`);
    assert.equal(f.tag, p.tag, `${p.id}: same tag as its fact`);
    assert.equal(f.sourceUrl, p.sourceUrl, `${p.id}: same source as its fact`);
    assert.equal(f.asOf, p.asOf, `${p.id}: same date as its fact`);
  }
  assert.deepEqual(pmjayOf(s.db, BANYAN_TREE.id), BANYAN_PMJAY);
  assert.deepEqual(pmjayOf(s.db, "h-default"), CITY_DISTRICT_PMJAY);
  assert.equal(BANYAN_PMJAY.pilotNoReferral, false, "Banyan Tree is not one of the four pilot hospitals");
  const own = s.db.prepare("SELECT ownership, demo FROM hospital WHERE id = ?");
  assert.deepEqual({ ...(own.get(BANYAN_TREE.id) as object) }, { ownership: "private", demo: 1 });
  assert.deepEqual({ ...(own.get("h-default") as object) }, { ownership: "public", demo: 1 });
  assert.equal(coverRows(s.db), 0, "Meenakshi has no card saved");
});

test("CH-13.T2 seed: runs twice without harm; a reset removes her saved card", () => {
  const s = setup();
  seedFeatures(s.db);
  seedFeatures(s.db);
  assert.equal(packages(s.db).length, 2);
  saveCard(s.db, MEENAKSHI.patientId);
  assert.equal(coverRows(s.db), 1);
  seedFeatures(s.db);
  assert.equal(coverRows(s.db), 0, "the seed deletes her card");
  saveCard(s.db, MEENAKSHI.patientId);
  resetDemo({ cfg: s.cfg, db: s.db, repos: s.repos });
  assert.equal(coverRows(s.db), 0, "a reset leaves her with no card");
  assert.equal(packages(s.db).length, 2);
  assert.deepEqual(pmjayOf(s.db, BANYAN_TREE.id), BANYAN_PMJAY);
});

test("CH-13.T2 tables: only the last 4 of a card number fit; a deleted patient takes her card along", () => {
  const s = setup();
  const at = nowIso();
  assert.throws(() =>
    s.db
      .prepare(
        `INSERT INTO patient_cover (patient_id, scheme, card_last4, method, read_mode, confirm_method, confirmed_at,
           created_at, updated_at) VALUES (?, 'pmjay', '123456789012', 'voice', 'rules', 'voice', ?, ?, ?)`,
      )
      .run(MEENAKSHI.patientId, at, at, at),
  );
  const p = s.repos.patients.create({
    name: "Test Patient",
    ageYears: 71,
    sex: "F",
    phone: null,
    abhaNumber: null,
    preferredLanguage: "kn-IN",
    allergies: [],
    chronic: [],
  });
  saveCard(s.db, p.id);
  assert.equal(coverRows(s.db), 1);
  s.db.prepare("DELETE FROM patient WHERE id = ?").run(p.id);
  assert.equal(coverRows(s.db), 0);
});

test("CH-13.T2 packages: an empty table (DEMO_MODE off, or an old volume) reads the shipped file", () => {
  const s = setup({ DEMO_MODE: "off" });
  s.db.prepare("DELETE FROM pmjay_package").run();
  assert.deepEqual(packages(s.db), shippedPackages());
  assert.equal(shippedPackages().find((p) => p.procedureId === "tkr")?.rateInr, 65000);
});
