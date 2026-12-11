import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "./config.ts";
import { openDb } from "./db/connection.ts";
import { createRepos, nowIso } from "./db/repos.ts";
import { resetDemo, seedIfEmpty } from "./db/seed.ts";
import { demoCases, seed as seedP5 } from "./db/seed-p5.ts";
import { loadPrompts } from "./ai/prompts.ts";
import type { Deps } from "./http.ts";
import { createApp } from "./app.ts";
import { similarPanel } from "./similar/panel.ts";
import { createSimilar } from "./similar/similar.ts";
import { loadRecord } from "./similar/features.ts";
import { herFeatures } from "../shared/similar/features.ts";
import { extractLine } from "../shared/schemas/record-extract.ts";
import { ProgressPoint } from "../shared/schemas/similar.ts";

/** CH-15: P5 · patients like this one, on the seeded demo database, through the API. */
function setup(env: Record<string, string> = {}) {
  const cfg = loadConfig({ DATA_DIR: ":memory:", DEMO_MODE: "on", ...env } as NodeJS.ProcessEnv);
  const db = openDb(":memory:");
  const repos = createRepos(db);
  seedIfEmpty({ cfg, db, repos });
  const d: Deps = { cfg, db, repos, llm: null, speech: null, prompts: loadPrompts() };
  const app = createApp(d, { distDir: "__none__", ready: () => true });
  /** One browser: it keeps the cookies the server sets and sends them back. */
  const browser = () => {
    const jar = new Map<string, string>();
    const call = async (method: string, path: string, body?: unknown) => {
      const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
      const res = await app.request(path, {
        method,
        headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      for (const line of res.headers.getSetCookie()) {
        const pair = line.split(";")[0]!;
        const name = pair.slice(0, pair.indexOf("="));
        const value = pair.slice(pair.indexOf("=") + 1);
        if (!value || /max-age=0/i.test(line)) jar.delete(name);
        else jar.set(name, value);
      }
      return { status: res.status, json: (await res.json()) as any, headers: res.headers };
    };
    return { call };
  };
  return { cfg, db, repos, d, browser };
}

/** Phone sign-in with the demo code, as the app does it. */
async function signIn(s: ReturnType<typeof setup>, phone: string) {
  const b = s.browser();
  const otp = await b.call("POST", "/api/auth/otp", { phone });
  assert.equal(otp.status, 200, JSON.stringify(otp.json));
  const v = await b.call("POST", "/api/auth/verify", { phone, code: otp.json.demoCode });
  assert.equal(v.status, 200, JSON.stringify(v.json));
  return b;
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
  // Only this test's own X-ray: CH-11 seeds her demo papers, which would blur what is hidden here.
  s.db.prepare("DELETE FROM record_item WHERE patient_id = ?").run(PID);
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

test("C9: her recording kept as words only is labelled as her words, never as an AI summary", () => {
  const s = setup();
  s.db.prepare("DELETE FROM record_item WHERE patient_id = ?").run(PID);
  s.db
    .prepare(
      `INSERT INTO record_item (id, patient_id, kind, title, item_date, source, text, extract_mode, hidden, demo, created_at)
       VALUES ('ri-words', ?, 'recording', 'Visit recording', '2026-11-02', 'Her recording', ?, 'none', 0, 0, ?)`,
    )
    .run(PID, "My right knee hurts on the stairs.", nowIso());
  const item = loadRecord(s.d, PID, "patient", "en-IN")!.record.items[0]!;
  assert.equal(item.label.text, "Words from your recording · not checked by a doctor");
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

// --- T5: service, routes and the doctor's panel

const KARTHIK = "9000000022";
const URL_SIMILAR = `/api/me/patients/${PID}/similar`;
const yes = { answer: "yes", method: "voice", heard: "ஆமாம்", language: "ta-IN" };
const panel = (s: ReturnType<typeof setup>, over: Partial<Parameters<typeof similarPanel>[1]> = {}) =>
  similarPanel(s.d, {
    patientId: PID,
    hospitalId: "h-banyan",
    procedure: null,
    audience: "doctor",
    lang: "en-IN",
    ...over,
  });

test("Karthik opens Similar for Amma: the notice first, then knee replacements at Banyan Tree", async () => {
  const s = setup();
  const b = await signIn(s, KARTHIK);
  const first = await b.call("GET", URL_SIMILAR);
  assert.equal(first.status, 200);
  assert.equal(first.json.status, "notice_required");
  assert.deepEqual(first.json.notice, { version: 1, answer: null });
  assert.deepEqual(first.json.cases, []);
  assert.deepEqual(first.json.features, [], "her record isn't compared before her yes");
  assert.equal(first.json.summary, null);
  assert.equal(first.json.procedure.id, "tkr");
  assert.equal(first.json.procedure.from, "record");
  assert.match(first.json.procedure.sourceText, /knee replacement/);
  assert.equal(first.json.hospital.id, "h-banyan");
  assert.equal(first.json.hospital.from, "has_cases", "the GP's hospital has too few");
  assert.deepEqual(
    first.json.hospitals.map((h: { id: string }) => h.id),
    ["h-default", "h-banyan"],
  );

  const said = await b.call("POST", `${URL_SIMILAR}/notice`, yes);
  assert.deepEqual(said.json, { ok: true, answer: "yes" });
  const row = s.db.prepare("SELECT * FROM p5_notice WHERE patient_id = ?").get(PID) as Record<
    string,
    unknown
  >;
  assert.equal(row.by_account, "a-karthik");
  assert.equal(row.method, "voice");
  assert.equal(row.heard, "ஆமாம்", "her words are kept with her answer");
  const audits = s.db.prepare("SELECT type, payload_json FROM audit_event WHERE type LIKE 'p5_%'").all() as {
    type: string;
    payload_json: string;
  }[];
  assert.ok(audits.some((a) => a.type === "p5_notice"));
  assert.ok(
    audits.every((a) => !a.payload_json.includes("ஆமாம்")),
    "never her words in the audit",
  );

  const r = await b.call("GET", `${URL_SIMILAR}?lang=ta-IN`);
  assert.equal(r.json.status, "ok");
  assert.equal(r.json.view, "cases");
  assert.equal(r.json.k, 5);
  assert.deepEqual(r.json.labels, { demo: true, deidentified: true });
  // With CH-11's X-ray report in her record, her KL grade (IV) is known too.
  assert.equal(r.json.summary.n, 30);
  assert.deepEqual(r.json.summary.count, { kind: "exact", x: 23 });
  assert.equal(r.json.cases.length, 8);
  assert.equal(r.json.someHidden, true);
  for (const c of r.json.cases) assert.ok(c.similarity >= 80);
  const dx = r.json.features.find((f: { feature: string }) => f.feature === "dxGroup");
  assert.equal(dx.value, "M17");
  assert.equal(dx.source.label.key, "doctor_confirmed");
  assert.match(dx.source.label.text, /[஀-௿]/, "labels in Tamil");
  const cases = JSON.stringify(r.json.cases);
  assert.doesNotMatch(
    cases,
    /oc-|h-banyan|Metformin|Amlodipine|Dr |2026-|"id"/,
    "no ids, dates, medicines, doctors",
  );
  assert.ok(audits.length >= 1);
  const query = s.db
    .prepare("SELECT payload_json FROM audit_event WHERE type = 'p5_query' ORDER BY at DESC")
    .get() as {
    payload_json: string;
  };
  assert.deepEqual(JSON.parse(query.payload_json), {
    patientId: PID,
    audience: "patient",
    hospitalId: "h-banyan",
    procedure: "tkr",
    status: "ok",
    shown: 8,
  });
});

test("too few at City District: nothing but the reason, not even a count", async () => {
  const s = setup();
  const b = await signIn(s, KARTHIK);
  await b.call("POST", `${URL_SIMILAR}/notice`, yes);
  const r = await b.call("GET", `${URL_SIMILAR}?hospitalId=h-default`);
  assert.equal(r.json.status, "too_few");
  assert.equal(r.json.hospital.from, "chosen");
  assert.equal(r.json.summary, null);
  assert.deepEqual(r.json.cases, []);
  assert.equal(r.json.someHidden, false);
});

test("bad queries: an unknown hospital, procedure or language; a procedure not in her notes", async () => {
  const s = setup();
  const b = await signIn(s, KARTHIK);
  assert.equal((await b.call("GET", `${URL_SIMILAR}?hospitalId=h-nowhere`)).status, 404);
  for (const q of ["procedure=heart", "lang=xx-XX", `hospitalId=${"h".repeat(65)}`]) {
    const r = await b.call("GET", `${URL_SIMILAR}?${q}`);
    assert.equal(r.status, 400, q);
    assert.equal(r.json.error.code, "invalid_query");
  }
  assert.equal((await b.call("GET", `${URL_SIMILAR}?procedure=thr`)).status, 400, "not planned for her");
  const bad = await b.call("POST", `${URL_SIMILAR}/notice`, {
    answer: "maybe",
    method: "tap",
    heard: null,
    language: "ta-IN",
  });
  assert.equal(bad.status, 400);
});

test("only accounts with access; a no is respected, and can be changed", async () => {
  const s = setup();
  const anon = s.browser();
  assert.equal((await anon.call("GET", URL_SIMILAR)).status, 401);
  const stranger = await signIn(s, "9000000099");
  assert.equal((await stranger.call("GET", URL_SIMILAR)).status, 403);
  assert.equal((await stranger.call("POST", `${URL_SIMILAR}/notice`, yes)).status, 403);
  const her = await signIn(s, "9000000021");
  await her.call("POST", `${URL_SIMILAR}/notice`, {
    answer: "no",
    method: "tap",
    heard: null,
    language: "ta-IN",
  });
  const no = await her.call("GET", URL_SIMILAR);
  assert.equal(no.json.status, "declined");
  assert.deepEqual([no.json.cases, no.json.summary, no.json.features], [[], null, []]);
  assert.equal((await panel(s)).status, "declined", "the doctor gets nothing either");
  await her.call("POST", `${URL_SIMILAR}/notice`, { ...yes, method: "tap", heard: null });
  assert.equal((await her.call("GET", URL_SIMILAR)).json.status, "ok");
});

test("the doctor's panel: waits for her yes, then cases at the doctor's hospital, in English", async () => {
  const s = setup({ P5_PATIENT_VIEW: "summary" });
  const pending = await panel(s);
  assert.equal(pending.status, "notice_pending");
  assert.deepEqual(pending.cases, []);
  const b = await signIn(s, KARTHIK);
  await b.call("POST", `${URL_SIMILAR}/notice`, yes);
  const r = await panel(s);
  assert.equal(r.status, "ok");
  assert.equal(r.audience, "doctor");
  assert.equal(r.view, "cases", "doctors always see cases");
  assert.equal(r.cases.length, 8);
  assert.equal(r.hospital?.from, "doctor");
  assert.deepEqual(
    r.procedures.map((p) => [p.id, p.planned]),
    [
      ["tkr", true],
      ["thr", false],
    ],
  );
  assert.match(r.features.find((f) => f.feature === "dxGroup")!.source!.label!.text, /^Doctor-confirmed/);
  const words = await panel(s, { procedure: "knee replacement" });
  assert.equal(words.procedure?.id, "tkr");
  const hip = await panel(s, { procedure: "thr" });
  assert.equal(hip.status, "too_few", "no hip replacements at Banyan Tree");
  assert.equal(hip.procedure?.from, "doctor");
  await assert.rejects(panel(s, { procedure: "cataract surgery" }), /not known/);
  const guest = await panel(s, { hospitalId: null });
  assert.equal(guest.status, "no_hospital", "a guest doctor");
  assert.equal(guest.labels.demo, true, "demo mode: the demo label on every state");
  // Her app, in the summary view: the summary, no cases.
  const mine = await b.call("GET", URL_SIMILAR);
  assert.equal(mine.json.view, "summary");
  assert.equal(mine.json.summary.n, 30);
  assert.deepEqual(mine.json.cases, []);
});

test("a doctor never gets what she hid: the visit with the referral and its diagnosis", async () => {
  const s = setup();
  const b = await signIn(s, KARTHIK);
  await b.call("POST", `${URL_SIMILAR}/notice`, yes);
  s.repos.visits.setHidden("v-meenakshi-3", true);
  assert.equal((await panel(s)).status, "no_procedure", "the planned procedure was in the hidden visit");
  const r = await panel(s, { procedure: "tkr" });
  assert.equal(r.status, "ok");
  assert.equal(r.procedure?.from, "doctor");
  const json = JSON.stringify(r.features);
  assert.doesNotMatch(json, /Primary osteoarthritis of the right knee, severe/);
  assert.equal(r.features.find((f) => f.feature === "dxGroup")!.value, "M17", "earlier visits say so too");
  // Her own view still uses all of her record.
  assert.equal((await b.call("GET", URL_SIMILAR)).json.procedure.id, "tkr");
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
  const b = await signIn(s, KARTHIK);
  await b.call("POST", `${URL_SIMILAR}/notice`, yes);
  const five = await b.call("GET", `${URL_SIMILAR}?hospitalId=h-test`);
  assert.equal(five.json.status, "ok");
  assert.equal(five.json.summary.n, 5, "Banyan Tree's cases don't count here");
  assert.deepEqual(five.json.summary.count, { kind: "all" });
  assert.equal(five.json.cases[0].similarity, 100);
  assert.equal(five.json.cases[0].features.ageBand, "70+");
  for (const [column, value] of [
    ["consent", 0],
    ["sensitive", 1],
    ["months_since", 4],
  ] as const) {
    s.db.prepare(`UPDATE outcome_case SET ${column} = ? WHERE id = 't-5'`).run(value);
    assert.equal((await b.call("GET", `${URL_SIMILAR}?hospitalId=h-test`)).json.status, "too_few", column);
    s.db
      .prepare("UPDATE outcome_case SET consent = 1, sensitive = 0, months_since = 9 WHERE id = 't-5'")
      .run();
  }
  s.db.prepare("UPDATE outcome_case SET features_json = 'not json' WHERE id = 't-1'").run();
  assert.equal(
    (await b.call("GET", `${URL_SIMILAR}?hospitalId=h-test`)).json.status,
    "too_few",
    "a bad row is skipped",
  );
});

test("outside demo mode the demo label comes from the data: none without a hospital, on for demo cases", async () => {
  const s = setup({ DEMO_MODE: "off" });
  assert.deepEqual((await panel(s, { hospitalId: null })).labels, { demo: false, deidentified: true });
  const pending = await panel(s);
  assert.equal(pending.labels.demo, true, "Banyan Tree is a demo hospital");
  // No SMS outside demo mode, so her yes is stored as the route would store it.
  createSimilar(s.d).saveNotice(
    PID,
    { answer: "yes", method: "voice", heard: "ஆமாம்", language: "ta-IN" },
    "a-karthik",
    "family",
  );
  const r = await panel(s);
  assert.equal(r.status, "ok");
  assert.equal(r.labels.demo, true);
});

test("a child is never compared, nor asked", async () => {
  const s = setup();
  s.db.prepare("UPDATE patient SET age_years = 12 WHERE id = ?").run(PID);
  const b = await signIn(s, KARTHIK);
  const r = await b.call("GET", URL_SIMILAR);
  assert.equal(r.json.status, "excluded");
  assert.equal(r.json.procedure, null);
});

test("30 requests a minute per client, then 429", async () => {
  const s = setup();
  const b = await signIn(s, KARTHIK);
  for (let i = 0; i < 30; i++) assert.equal((await b.call("GET", URL_SIMILAR)).status, 200);
  const r = await b.call("GET", URL_SIMILAR);
  assert.equal(r.status, 429);
  assert.equal(r.json.error.code, "rate_limited");
  assert.equal(r.headers.get("retry-after"), "60");
});
