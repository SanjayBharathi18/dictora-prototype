import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "./db/connection.ts";
import { nowIso } from "./db/repos.ts";
import { resetDemo } from "./db/seed.ts";
import { demoCases, seed as seedP5 } from "./db/seed-p5.ts";
import { similarPanel } from "./similar/panel.ts";
import { loadRecord } from "./similar/features.ts";
import { herFeatures } from "../shared/similar/features.ts";
import { extractLine } from "../shared/schemas/record-extract.ts";
import { ProgressPoint } from "../shared/schemas/similar.ts";
import { setup, signedIn, type Setup } from "./test/kit.ts";

/** P5, patients like this one (the doctor's panel), on the seeded demo database. */

const PID = "p-meenakshi";

/** An uploaded X-ray report, read (demo), that she may hide. */
function addXray(s: Setup, hidden: boolean) {
  const extract = {
    docType: "imaging_report",
    title: "X-ray report, both knees",
    date: "2026-10-20",
    facility: "Banyan Tree Orthopaedic Hospital",
    author: null,
    lines: [
      extractLine({
        id: "l1",
        kind: "impression",
        text: "Severe tricompartmental OA, right knee, KL grade IV",
        side: "right",
      }),
    ],
  };
  s.db
    .prepare(
      `INSERT INTO record_item (id, patient_id, kind, title, item_date, source, text, extract_json, extract_mode, hidden, demo, created_at)
       VALUES ('ri-xray', ?, 'upload', 'X-ray report, both knees', '2026-10-20', 'Upload', NULL, ?, 'demo', ?, 1, ?)`,
    )
    .run(PID, JSON.stringify(extract), hidden ? 1 : 0, nowIso());
}

test("her record for P5: confirmed visits newest first, the planned knee replacement, labels in the language asked", () => {
  const s = setup();
  const r = loadRecord(s.deps, PID, "ta-IN")!;
  assert.equal(r.record.visits.length, 3);
  assert.equal(r.record.ageYears, 72);
  assert.deepEqual(
    r.planned.map((p) => [p.id, p.side]),
    [["tkr", null]],
  );
  assert.match(r.planned[0]!.sourceText ?? "", /knee replacement/);
  assert.equal(r.planned[0]!.label?.key, "doctor_confirmed");
  assert.match(r.planned[0]!.label!.text, /[஀-௿]/, "the label is in Tamil");
  const h = herFeatures(r.record, r.planned[0]!);
  assert.equal(h.features.dxGroup, "M17");
  assert.equal(h.features.side, "right");
  assert.equal(loadRecord(s.deps, "p-nobody", "en-IN"), null);
});

test("a doctor never gets what she hid", () => {
  const s = setup();
  // Only this test's own X-ray: the seed adds her demo papers, which would blur what is hidden here.
  s.db.prepare("DELETE FROM record_item WHERE patient_id = ?").run(PID);
  addXray(s, false);
  const shown = loadRecord(s.deps, PID, "en-IN")!;
  assert.equal(shown.record.items.length, 1);
  assert.equal(herFeatures(shown.record, shown.planned[0] ?? null).features.kl, 4);
  s.db.prepare("UPDATE record_item SET hidden = 1 WHERE id = 'ri-xray'").run();
  s.repos.visits.setHidden("v-meenakshi-3", true);
  const doctor = loadRecord(s.deps, PID, "en-IN")!;
  assert.equal(doctor.record.visits.length, 2);
  assert.equal(doctor.record.items.length, 0);
  assert.deepEqual(doctor.planned, [], "the referral was in the hidden visit");
  const h = herFeatures(doctor.record, null);
  assert.equal(h.features.kl, null);
  assert.equal(h.features.dxGroup, "M17", "the earlier visits still say knee OA");
});

test("an item read neither live nor from a demo file gives no read-out", () => {
  const s = setup();
  addXray(s, false);
  s.db.prepare("UPDATE record_item SET extract_mode = 'none' WHERE id = 'ri-xray'").run();
  const r = loadRecord(s.deps, PID, "en-IN")!;
  assert.equal(r.record.items[0]!.extract, null);
});

test("her recording kept as words only is labelled as her words, never as an AI summary", () => {
  const s = setup();
  s.db.prepare("DELETE FROM record_item WHERE patient_id = ?").run(PID);
  s.db
    .prepare(
      `INSERT INTO record_item (id, patient_id, kind, title, item_date, source, text, extract_mode, hidden, demo, created_at)
       VALUES ('ri-words', ?, 'recording', 'Visit recording', '2026-11-02', 'Her recording', ?, 'none', 0, 0, ?)`,
    )
    .run(PID, "My right knee hurts on the stairs.", nowIso());
  const item = loadRecord(s.deps, PID, "en-IN")!.record.items[0]!;
  assert.equal(
    item.label.text,
    "Words from her recording · not checked by a doctor",
    "the doctor reads “her”",
  );
});

// --- Schema and synthetic cohort

type CaseRow = {
  id: string;
  hospital_id: string;
  procedure: string;
  dx_group: string;
  age_band: string;
  sex: string;
  side: string;
  features_json: string;
  progress_json: string;
  months_since: number;
  sensitive: number;
  consent: number;
  demo: number;
};
const allCases = (s: Setup) => s.db.prepare("SELECT * FROM outcome_case ORDER BY id").all() as CaseRow[];

test("the cohort: 150 knee replacements at Banyan Tree and 4 at City District, all demo and opted in", () => {
  const s = setup();
  const rows = allCases(s);
  assert.equal(rows.filter((r) => r.hospital_id === "h-banyan").length, 150);
  assert.equal(rows.filter((r) => r.hospital_id === "h-default").length, 4);
  assert.ok(rows.every((r) => r.demo === 1 && r.consent === 1 && r.procedure === "tkr"));
  assert.deepEqual(
    (s.db.prepare("PRAGMA table_info(outcome_case)").all() as { name: string }[]).map((c) => c.name),
    [
      "id",
      "hospital_id",
      "procedure",
      "dx_group",
      "age_band",
      "sex",
      "side",
      "features_json",
      "progress_json",
      "months_since",
      "sensitive",
      "consent",
      "demo",
      "created_at",
    ],
    "no name, date of surgery, doctor, free text or medicine",
  );
});

test("the same rows on every run, and a second seed changes nothing", () => {
  assert.deepEqual(demoCases(), demoCases());
  const a = setup();
  const b = setup();
  assert.deepEqual(allCases(a), allCases(b));
  seedP5(a.db);
  assert.deepEqual(allCases(a), allCases(b));
});

test("the cohort looks like knee replacement patients, and recovery never goes back", () => {
  const rows = allCases(setup()).filter((r) => r.hospital_id === "h-banyan");
  const share = (f: (r: CaseRow) => boolean) => rows.filter(f).length / rows.length;
  const features = (r: CaseRow) =>
    JSON.parse(r.features_json) as { kl: number | null; diabetes: boolean; hypertension: boolean };
  assert.ok(share((r) => r.sex === "F") > 0.6, "mostly women");
  assert.ok(share((r) => r.age_band === "60-69" || r.age_band === "70+") > 0.7, "mostly 60s and 70s");
  assert.ok(share((r) => r.dx_group === "M17") > 0.9, "knee osteoarthritis");
  assert.ok(share((r) => [3, 4].includes(features(r).kl ?? 0)) > 0.85, "KL 3–4");
  const diabetes = share((r) => features(r).diabetes);
  assert.ok(diabetes > 0.22 && diabetes < 0.4, `diabetes ${diabetes}`);
  const bp = share((r) => features(r).hypertension);
  assert.ok(bp > 0.4 && bp < 0.62, `blood pressure ${bp}`);
  assert.equal(rows.filter((r) => r.months_since < 6).length, 10, "recent: stored, never shown");
  assert.equal(rows.filter((r) => r.sensitive === 1).length, 3);
  const order = {
    walking: ["walker", "stick", "unaided"],
    pain: ["severe", "moderate", "mild", "none"],
    stairs: ["unable", "with_help", "independent"],
    daily: ["needs_help", "some_help", "independent"],
  } as const;
  let walked = 0;
  for (const r of rows) {
    const progress = ProgressPoint.array().parse(JSON.parse(r.progress_json));
    assert.deepEqual(
      progress.map((p) => p.at),
      ["2w", "6w", "3m", "1y"].slice(
        0,
        r.months_since >= 12 ? 4 : r.months_since >= 3 ? 3 : r.months_since >= 2 ? 2 : 1,
      ),
    );
    for (const scale of ["walking", "pain", "stairs", "daily"] as const) {
      const steps = progress.map((p) => (order[scale] as readonly string[]).indexOf(p[scale]!));
      assert.deepEqual(
        steps,
        [...steps].sort((x, y) => x - y),
        `${r.id} ${scale}`,
      );
    }
    const six = progress.find((p) => p.at === "6w")?.walking;
    if (six === "stick" || six === "unaided") walked++;
  }
  assert.ok(
    walked / rows.length > 0.6 && walked / rows.length < 0.92,
    "most, not all, walk with a stick by 6 weeks",
  );
});

test("a demo reset brings the cohort back; a hospital that isn't there gets no cases", () => {
  const s = setup();
  resetDemo({ cfg: s.cfg, db: s.db, repos: s.repos });
  assert.equal(allCases(s).length, 154);
  const bare = openDb(":memory:");
  seedP5(bare);
  const hospitals = new Set(
    (bare.prepare("SELECT id FROM hospital").all() as { id: string }[]).map((r) => r.id),
  );
  const rows = bare.prepare("SELECT hospital_id FROM outcome_case").all() as { hospital_id: string }[];
  assert.ok(!hospitals.has("h-banyan"));
  assert.ok(rows.every((r) => hospitals.has(r.hospital_id)));
  assert.ok(!rows.some((r) => r.hospital_id === "h-banyan"));
});

test("the tables refuse what they must never hold", () => {
  const s = setup();
  const insert = (ageBand: string, side: string) =>
    s.db
      .prepare(
        `INSERT INTO outcome_case (id, hospital_id, procedure, dx_group, age_band, sex, side, months_since, created_at)
         VALUES ('x', 'h-banyan', 'tkr', 'M17', ?, 'F', ?, 8, ?)`,
      )
      .run(ageBand, side, nowIso());
  assert.throws(() => insert("72", "right"), /CHECK/, "an age, not a band");
  assert.throws(() => insert("70+", "upper"), /CHECK/);
  assert.throws(
    () =>
      s.db
        .prepare(
          "INSERT INTO p5_notice (patient_id, version, answer, method, language, answered_at) VALUES ('p-meenakshi', 1, 'maybe', 'tap', 'ta-IN', ?)",
        )
        .run(nowIso()),
    /CHECK/,
  );
});

// --- The service behind the doctor's panel

const panel = (s: Setup, over: Partial<Parameters<typeof similarPanel>[1]> = {}) =>
  similarPanel(s.deps, {
    patientId: PID,
    hospitalId: "h-banyan",
    procedure: null,
    audience: "doctor",
    lang: "en-IN",
    ...over,
  });

test("the doctor's panel: knee replacements like hers at his hospital, in English, audited without words", async () => {
  const s = setup();
  const r = await panel(s);
  assert.equal(r.status, "ok");
  assert.equal(r.k, 5);
  assert.deepEqual(r.labels, { demo: true, deidentified: true });
  assert.equal(r.procedure?.id, "tkr");
  assert.equal(r.procedure?.from, "record");
  assert.match(r.procedure?.sourceText ?? "", /knee replacement/);
  assert.deepEqual(r.hospital, { id: "h-banyan", name: "Banyan Tree Orthopaedic Hospital", demo: true });
  assert.deepEqual(
    r.procedures.map((p) => [p.id, p.planned]),
    [
      ["tkr", true],
      ["thr", false],
    ],
  );
  // With the demo X-ray report in her record, her KL grade (IV) is known too.
  assert.equal(r.summary?.n, 30);
  assert.deepEqual(r.summary?.count, { kind: "exact", x: 23 });
  assert.equal(r.cases.length, 8);
  assert.equal(r.someHidden, true);
  for (const c of r.cases) assert.ok(c.similarity >= 80);
  const dx = r.features.find((f) => f.feature === "dxGroup")!;
  assert.equal(dx.value, "M17");
  assert.equal(dx.source?.label?.key, "doctor_confirmed");
  assert.match(dx.source?.label?.text ?? "", /^Doctor-confirmed/);
  assert.doesNotMatch(
    JSON.stringify(r.cases),
    /oc-|h-banyan|Metformin|Amlodipine|Dr |2026-|"id"/,
    "no ids, dates, medicines, doctors",
  );
  const query = s.db
    .prepare("SELECT actor, payload_json FROM audit_event WHERE type = 'p5_query' ORDER BY at DESC")
    .get() as { actor: string; payload_json: string };
  assert.equal(query.actor, "doctor");
  assert.deepEqual(JSON.parse(query.payload_json), {
    patientId: PID,
    hospitalId: "h-banyan",
    procedure: "tkr",
    status: "ok",
    shown: 8,
  });

  const words = await panel(s, { procedure: "knee replacement" });
  assert.equal(words.procedure?.id, "tkr");
  const hip = await panel(s, { procedure: "thr" });
  assert.equal(hip.status, "too_few", "no hip replacements at Banyan Tree");
  assert.equal(hip.procedure?.from, "doctor");
  assert.equal(hip.summary, null);
  assert.deepEqual(hip.cases, []);
  await assert.rejects(panel(s, { procedure: "cataract surgery" }), /not known/);
  const guest = await panel(s, { hospitalId: null });
  assert.equal(guest.status, "no_hospital", "a guest doctor");
  assert.equal(guest.labels.demo, true, "demo mode: the demo label on every state");
  await assert.rejects(panel(s, { hospitalId: "h-nowhere" }), /Hospital not found/);
});

test("a no she gave to the one-time notice her app used to ask still stands", async () => {
  const s = setup();
  s.db
    .prepare(
      "INSERT INTO p5_notice (patient_id, version, answer, method, language, answered_at) VALUES (?, 1, 'no', 'tap', 'ta-IN', ?)",
    )
    .run(PID, nowIso());
  const no = await panel(s);
  assert.equal(no.status, "declined");
  assert.deepEqual([no.cases, no.summary, no.features], [[], null, []]);
  s.db.prepare("UPDATE p5_notice SET answer = 'yes' WHERE patient_id = ?").run(PID);
  assert.equal((await panel(s)).status, "ok");
});

test("her app has no similar-patients screen: the routes are gone", async () => {
  const s = setup();
  const b = await signedIn(s, "9000000022");
  const url = `/api/me/patients/${PID}/similar`;
  assert.equal((await b.call("GET", url)).status, 404);
  const notice = { answer: "yes", method: "tap", heard: null, language: "ta-IN" };
  assert.equal((await b.call("POST", `${url}/notice`, notice)).status, 404);
});

test("a doctor never gets what she hid: the visit with the referral and its diagnosis", async () => {
  const s = setup();
  s.repos.visits.setHidden("v-meenakshi-3", true);
  assert.equal((await panel(s)).status, "no_procedure", "the planned procedure was in the hidden visit");
  const r = await panel(s, { procedure: "tkr" });
  assert.equal(r.status, "ok");
  assert.equal(r.procedure?.from, "doctor");
  const json = JSON.stringify(r.features);
  assert.doesNotMatch(json, /Primary osteoarthritis of the right knee, severe/);
  assert.equal(r.features.find((f) => f.feature === "dxGroup")!.value, "M17", "earlier visits say so too");
});

test("only this hospital's opted-in, eligible cases count", async () => {
  const s = setup();
  const at = nowIso();
  s.db
    .prepare(
      "INSERT INTO hospital (id, name, ownership, address, department, created_at) VALUES ('h-test', 'Test Hospital', 'private', 'Test Road', 'Orthopaedics OPD', ?)",
    )
    .run(at);
  const features = JSON.stringify({
    kl: 4,
    diabetes: true,
    hypertension: true,
    bmiBand: null,
    hba1cBand: null,
  });
  const progress = JSON.stringify([
    { at: "2w", walking: "walker", pain: "moderate", stairs: "unable", daily: "needs_help" },
    { at: "6w", walking: "stick", pain: "mild", stairs: "with_help", daily: "some_help" },
    { at: "3m", walking: "unaided", pain: "mild", stairs: "independent", daily: "independent" },
  ]);
  for (let i = 1; i <= 5; i++)
    s.db
      .prepare(
        `INSERT INTO outcome_case (id, hospital_id, procedure, dx_group, age_band, sex, side, features_json, progress_json,
           months_since, sensitive, consent, demo, created_at) VALUES (?, 'h-test', 'tkr', 'M17', '70+', 'F', 'right', ?, ?, 9, 0, 1, 1, ?)`,
      )
      .run(`t-${i}`, features, progress, at);
  const atTest = () => panel(s, { hospitalId: "h-test" });
  const five = await atTest();
  assert.equal(five.status, "ok");
  assert.equal(five.summary?.n, 5, "Banyan Tree's cases don't count here");
  assert.deepEqual(five.summary?.count, { kind: "all" });
  assert.equal(five.cases[0]?.similarity, 100);
  assert.equal(five.cases[0]?.features.ageBand, "70+");
  for (const [column, value] of [
    ["consent", 0],
    ["sensitive", 1],
    ["months_since", 4],
  ] as const) {
    s.db.prepare(`UPDATE outcome_case SET ${column} = ? WHERE id = 't-5'`).run(value);
    assert.equal((await atTest()).status, "too_few", column);
    s.db
      .prepare("UPDATE outcome_case SET consent = 1, sensitive = 0, months_since = 9 WHERE id = 't-5'")
      .run();
  }
  s.db.prepare("UPDATE outcome_case SET features_json = 'not json' WHERE id = 't-1'").run();
  assert.equal((await atTest()).status, "too_few", "a bad row is skipped");
});

test("outside demo mode the demo label comes from the data: none without a hospital, on for demo cases", async () => {
  const s = setup({ env: { DEMO_MODE: "off" } });
  assert.deepEqual((await panel(s, { hospitalId: null })).labels, { demo: false, deidentified: true });
  const hip = await panel(s, { procedure: "thr" });
  assert.equal(hip.status, "too_few");
  assert.equal(hip.labels.demo, true, "Banyan Tree is a demo hospital");
  const r = await panel(s);
  assert.equal(r.status, "ok");
  assert.equal(r.labels.demo, true);
});

test("a child is never compared", async () => {
  const s = setup();
  s.db.prepare("UPDATE patient SET age_years = 12 WHERE id = ?").run(PID);
  const r = await panel(s);
  assert.equal(r.status, "excluded");
  assert.equal(r.procedure, null);
  assert.deepEqual(r.cases, []);
});
