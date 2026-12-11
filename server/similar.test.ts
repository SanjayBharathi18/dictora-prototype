import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "./config.ts";
import { openDb } from "./db/connection.ts";
import { createRepos, nowIso } from "./db/repos.ts";
import { resetDemo, seedIfEmpty } from "./db/seed.ts";
import { demoCases, seed as seedP5 } from "./db/seed-p5.ts";
import { loadPrompts } from "./ai/prompts.ts";
import type { Deps } from "./http.ts";
import { loadRecord } from "./similar/features.ts";
import { herFeatures } from "../shared/similar/features.ts";
import { extractLine } from "../shared/schemas/record-extract.ts";
import { ProgressPoint } from "../shared/schemas/similar.ts";

/** CH-15: P5 · patients like this one, on the seeded demo database. */
function setup(env: Record<string, string> = {}) {
  const cfg = loadConfig({ DATA_DIR: ":memory:", DEMO_MODE: "on", ...env } as NodeJS.ProcessEnv);
  const db = openDb(":memory:");
  const repos = createRepos(db);
  seedIfEmpty({ cfg, db, repos });
  const d: Deps = { cfg, db, repos, llm: null, speech: null, prompts: loadPrompts() };
  return { cfg, db, repos, d };
}

const PID = "p-meenakshi";

/** An uploaded X-ray report, read (demo), that she may hide. */
function addXray(s: ReturnType<typeof setup>, hidden: boolean) {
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

test("her record for P5: confirmed visits newest first, the planned knee replacement, labels in her language", () => {
  const s = setup();
  const r = loadRecord(s.d, PID, "patient", "ta-IN")!;
  assert.equal(r.record.visits.length, 3);
  assert.equal(r.record.ageYears, 72);
  assert.deepEqual(
    r.planned.map((p) => [p.id, p.side, p.hospitalId]),
    [["tkr", null, "h-default"]],
  );
  assert.match(r.planned[0]!.sourceText ?? "", /knee replacement/);
  assert.equal(r.planned[0]!.label?.key, "doctor_confirmed");
  assert.match(r.planned[0]!.label!.text, /[஀-௿]/, "the label is in Tamil");
  const h = herFeatures(r.record, r.planned[0]!);
  assert.equal(h.features.dxGroup, "M17");
  assert.equal(h.features.side, "right");
  assert.equal(loadRecord(s.d, "p-nobody", "patient", "en-IN"), null);
});

test("a doctor never gets what she hid; she still has all of it", () => {
  const s = setup();
  addXray(s, true);
  s.repos.visits.setHidden("v-meenakshi-3", true);
  const mine = loadRecord(s.d, PID, "patient", "en-IN")!;
  assert.equal(mine.record.visits.length, 3);
  assert.equal(mine.record.items.length, 1);
  assert.equal(herFeatures(mine.record, mine.planned[0] ?? null).features.kl, 4);
  const doctor = loadRecord(s.d, PID, "doctor", "en-IN")!;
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
  const r = loadRecord(s.d, PID, "patient", "en-IN")!;
  assert.equal(r.record.items[0]!.extract, null);
});

// --- T4: schema and synthetic cohort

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
const allCases = (s: ReturnType<typeof setup>) =>
  s.db.prepare("SELECT * FROM outcome_case ORDER BY id").all() as CaseRow[];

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
