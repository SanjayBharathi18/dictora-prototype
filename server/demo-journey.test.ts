import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "./config.ts";
import { openDb } from "./db/connection.ts";
import { createRepos } from "./db/repos.ts";
import { resetDemo, seedFeatures, seedIfEmpty } from "./db/seed.ts";
import { addDoneVisit, buildNote, daysAgo, freeToken } from "./db/seed-helpers.ts";
import { loadPrompts } from "./ai/prompts.ts";
import { createApp } from "./app.ts";
import { createThread } from "./patient/thread.ts";
import { emptyNote } from "../shared/schemas/note.ts";
import { FORMULARY_BY_ID } from "../shared/clinical/formulary.ts";
import { plannedProcedures } from "../shared/record/procedures.ts";
import { BANYAN_TREE, MEENAKSHI, VIKRAM } from "../shared/demo/meenakshi.ts";
import {
  AfterSurgeryResult,
  DISCHARGE_DAYS_AGO,
  DISCHARGE_VISIT,
  DISCHARGE_VISIT_ID,
  JourneyStatus,
  PLAN_DAYS_AGO,
  PLANNING_VISIT,
  PLANNING_VISIT_ID,
  TIME_SKIP_LABEL,
} from "../shared/demo/knee-journey.ts";

const IST_MS = 5.5 * 3600_000;
const istDay = (iso: string) => new Date(Date.parse(iso) + IST_MS).toISOString().slice(0, 10);
const STEP = "/api/demo/journey/after-surgery";

function setup(env: Record<string, string> = {}, opts: { seed?: boolean } = {}) {
  const cfg = loadConfig({ DATA_DIR: ":memory:", DEMO_MODE: "on", ...env } as NodeJS.ProcessEnv);
  const db = openDb(":memory:");
  const repos = createRepos(db);
  if (opts.seed !== false) seedIfEmpty({ cfg, db, repos });
  const app = createApp(
    { cfg, db, repos, llm: null, speech: null, prompts: loadPrompts() },
    { distDir: "__none__", ready: () => true },
  );
  const call = async (method: string, path: string, headers: Record<string, string> = {}) => {
    const res = await app.request(path, {
      method,
      headers: { "content-type": "application/json", ...headers },
    });
    return { status: res.status, json: (await res.json()) as any };
  };
  return { cfg, db, repos, call, app };
}
type Setup = ReturnType<typeof setup>;

const herVisits = (s: Setup) => s.repos.visits.confirmedFor(MEENAKSHI.patientId);
const atBanyan = (s: Setup) => herVisits(s).filter((v) => v.hospitalId === BANYAN_TREE.id);
const count = (s: Setup, sql: string, ...args: unknown[]) =>
  (s.db.prepare(sql).get(...args) as { n: number }).n;

/** Dr Vikram's beat-4 consult, as the Rules parsers file his dictation, confirmed today. */
function liveConsult(s: Setup, plan: string): string {
  const date = daysAgo(0);
  const note = buildNote(
    ["Sulfa drugs (rash)"],
    "",
    "Primary osteoarthritis of the right knee, severe",
    plan,
    "Knee",
  );
  const { id } = addDoneVisit(s.repos, MEENAKSHI.patientId, date, freeToken(s.repos, date, 501), 300, note, {
    hospitalId: BANYAN_TREE.id,
    doctorId: VIKRAM.id,
    consent: { language: "ta-IN", transcript: "ஆமாம்" },
  });
  s.repos.segments.addMany(id, [
    {
      stage: "plan",
      speaker: "doctor",
      lang: "en-IN",
      text: plan,
      english: null,
      source: "typed",
      confidence: null,
      at: new Date().toISOString(),
    },
  ]);
  return id;
}

test("BUG-127: a seeded visit with a token from 501 starts and ends on its own day", () => {
  const s = setup();
  for (const ago of [1, 2, 7, 20]) {
    const date = daysAgo(ago);
    const token = freeToken(s.repos, date, 501);
    const { id } = addDoneVisit(s.repos, MEENAKSHI.patientId, date, token, 600, emptyNote(), {
      hospitalId: BANYAN_TREE.id,
      doctorId: VIKRAM.id,
    });
    const v = s.db.prepare("SELECT arrived_at, started_at, confirmed_at FROM visit WHERE id = ?").get(id) as {
      arrived_at: string;
      started_at: string;
      confirmed_at: string;
    };
    for (const at of [v.arrived_at, v.started_at, v.confirmed_at])
      assert.equal(istDay(at), date, `${ago} days ago`);
    assert.ok(Date.parse(v.confirmed_at) < Date.now(), "never in the future");
    assert.ok(v.arrived_at < v.started_at && v.started_at < v.confirmed_at);
  }
});

test("CH-16.R1.1: after a reset, the journey's start state", async () => {
  const s = setup();
  resetDemo(s);
  const visits = herVisits(s);
  assert.deepEqual(
    visits.map((v) => v.id),
    ["v-meenakshi-3", "v-meenakshi-2", "v-meenakshi-1"],
  );
  assert.equal(atBanyan(s).length, 0, "nothing at Banyan Tree yet");
  for (const id of ["ri-m-xray", "ri-m-old-rx", "abha-cataract-p-meenakshi", "abha-renal-p-meenakshi"])
    assert.equal(count(s, "SELECT COUNT(*) AS n FROM record_item WHERE id = ?", id), 1, id);
  const home = s.db.prepare("SELECT pincode FROM patient_home WHERE patient_id = ?").get(MEENAKSHI.patientId);
  assert.deepEqual({ ...(home as object) }, { pincode: "560011" });
  assert.equal(
    count(s, "SELECT COUNT(*) AS n FROM patient_cover WHERE patient_id = ?", MEENAKSHI.patientId),
    0,
  );
  assert.equal(count(s, "SELECT COUNT(*) AS n FROM p5_notice WHERE patient_id = ?", MEENAKSHI.patientId), 0);
  const status = JourneyStatus.parse((await s.call("GET", "/api/demo/journey")).json);
  assert.deepEqual(status.afterSurgery, { done: false, label: TIME_SKIP_LABEL, visits: [] });
});

test("CH-16.R2.1, R2.2, R2.4: After surgery adds the planning and discharge visits, labelled", async () => {
  const s = setup();
  const res = await s.call("POST", STEP);
  assert.equal(res.status, 200);
  const body = AfterSurgeryResult.parse(res.json);
  assert.equal(body.changed, true);
  assert.equal(body.done, true);
  assert.equal(body.label, "Demo: time skipped to after surgery");
  assert.deepEqual(
    body.visits.map((v) => [v.kind, v.made, v.visitId, v.date]),
    [
      ["planning", "added", PLANNING_VISIT_ID, daysAgo(PLAN_DAYS_AGO)],
      ["discharge", "added", DISCHARGE_VISIT_ID, daysAgo(DISCHARGE_DAYS_AGO)],
    ],
  );
  for (const v of body.visits) assert.ok(v.tokenNo >= 501, "tokens from 501");
  // Ordinary confirmed visits by Dr Vikram at Banyan Tree, newest first in her record.
  assert.deepEqual(
    atBanyan(s).map((v) => [v.id, v.doctorId, v.status, v.consent?.language]),
    [
      [DISCHARGE_VISIT_ID, VIKRAM.id, "done", "ta-IN"],
      [PLANNING_VISIT_ID, VIKRAM.id, "done", "ta-IN"],
    ],
  );
  const plan = s.repos.notes.get(PLANNING_VISIT_ID)!;
  assert.equal(plan.locked, true);
  assert.deepEqual(
    plannedProcedures(plan.note).map((p) => [p.id, p.side, p.sourceText]),
    [["tkr", "right", "Right total knee replacement"]],
  );
  const dis = s.repos.notes.get(DISCHARGE_VISIT_ID)!.note;
  assert.deepEqual(
    dis.plan.rx.map((r) => [r.generic, r.strength, r.frequency, r.pattern, r.durationValue, r.timing]),
    [
      ["Apixaban", "2.5 mg", "BD", "1-0-1", 14, null],
      ["Paracetamol", "650 mg", "TDS", "1-1-1", 10, "after_food"],
      ["Pantoprazole", "40 mg", "OD", "1-0-0", 14, "before_food"],
      ["Calcium + Vitamin D3", null, "OD", "0-1-0", 30, null],
      ["Tramadol", "50 mg", "SOS", null, null, null],
      ["Amlodipine", "5 mg", "OD", "1-0-0", null, null],
      ["Metformin", "500 mg", "BD", "1-0-1", null, "after_food"],
    ],
  );
  assert.deepEqual(
    dis.plan.advice.map((a) => a.text),
    [
      "Physiotherapy and walking with a walker every day.",
      "Watch for calf swelling or breathlessness: come to the hospital at once.",
    ],
  );
  assert.deepEqual([dis.plan.followUp?.afterValue, dis.plan.followUp?.afterUnit], [2, "weeks"]);
  // Tamil–English transcripts, labelled scripted; the label on each visit's audit trail.
  for (const id of [PLANNING_VISIT_ID, DISCHARGE_VISIT_ID]) {
    const segs = s.repos.segments.list(id);
    assert.ok(segs.some((x) => x.lang === "ta-IN") && segs.some((x) => x.lang === "en-IN"), id);
    assert.ok(segs.every((x) => x.source === "scripted"));
    const ev = s.db
      .prepare("SELECT actor, payload_json FROM audit_event WHERE visit_id = ? AND type = 'demo_time_skip'")
      .get(id) as { actor: string; payload_json: string };
    assert.equal(ev.actor, "demo");
    assert.equal(JSON.parse(ev.payload_json).label, TIME_SKIP_LABEL);
  }
  // Started on their own (past) day.
  for (const v of atBanyan(s)) assert.equal(istDay(v.startedAt!), v.visitDate);
});

test("CH-16.R2.5: After surgery again changes nothing", async () => {
  const s = setup();
  const first = AfterSurgeryResult.parse((await s.call("POST", STEP)).json);
  const visits = count(s, "SELECT COUNT(*) AS n FROM visit");
  const events = count(s, "SELECT COUNT(*) AS n FROM audit_event");
  const again = AfterSurgeryResult.parse((await s.call("POST", STEP)).json);
  assert.equal(again.changed, false);
  assert.deepEqual(again.visits, first.visits);
  assert.equal(count(s, "SELECT COUNT(*) AS n FROM visit"), visits);
  assert.equal(count(s, "SELECT COUNT(*) AS n FROM audit_event"), events);
  const status = JourneyStatus.parse((await s.call("GET", "/api/demo/journey")).json);
  assert.deepEqual(status.afterSurgery, { done: true, label: TIME_SKIP_LABEL, visits: first.visits });
});

test("CH-16.R2.3: the live consult of beat 4 moves back to the planning date; no second planning visit", async () => {
  const s = setup();
  const live = liveConsult(s, "Right total knee replacement under PM-JAY. Physiotherapy before surgery.");
  const segBefore = s.repos.segments.list(live)[0]!.at;
  const body = AfterSurgeryResult.parse((await s.call("POST", STEP)).json);
  const planDate = daysAgo(PLAN_DAYS_AGO);
  assert.deepEqual(
    body.visits.map((v) => [v.kind, v.made, v.visitId, v.date, v.from]),
    [
      ["planning", "moved", live, planDate, daysAgo(0)],
      ["discharge", "added", DISCHARGE_VISIT_ID, daysAgo(DISCHARGE_DAYS_AGO), null],
    ],
  );
  assert.equal(s.repos.visits.get(PLANNING_VISIT_ID), null);
  const moved = s.repos.visits.get(live)!;
  assert.ok(moved.tokenNo >= 501);
  for (const at of [moved.arrivedAt!, moved.startedAt!, moved.confirmedAt!, moved.consent!.at])
    assert.equal(istDay(at), planDate);
  const segAfter = s.repos.segments.list(live)[0]!.at;
  assert.equal(Date.parse(segBefore) - Date.parse(segAfter), PLAN_DAYS_AGO * 86_400_000, "whole days");
  // The consult kept its note; today's token 501 is free again.
  assert.equal(plannedProcedures(s.repos.notes.get(live)!.note)[0]?.id, "tkr");
  assert.equal(s.repos.visits.byToken(daysAgo(0), 501), null);
});

test("CH-16.R2.2: a consult that planned no knee replacement moves, and the planning visit is added", async () => {
  const s = setup();
  const live = liveConsult(s, "Physiotherapy twice a day. Review after 2 weeks.");
  const body = AfterSurgeryResult.parse((await s.call("POST", STEP)).json);
  // The moved consult keeps its time of day, so it sorts before or after the planning visit by the clock.
  assert.deepEqual(Object.fromEntries(body.visits.map((v) => [v.kind, [v.made, v.visitId]])), {
    consult: ["moved", live],
    planning: ["added", PLANNING_VISIT_ID],
    discharge: ["added", DISCHARGE_VISIT_ID],
  });
  assert.equal(body.visits.length, 3);
  const tokens = body.visits.filter((v) => v.kind !== "discharge").map((v) => v.tokenNo);
  assert.equal(new Set(tokens).size, 2, "one token each on the planning day");
});

test("CH-16.R2.6: demo mode only; hosted, the reset's admin code", async () => {
  const off = setup({ DEMO_MODE: "off" });
  assert.equal((await off.call("POST", STEP)).status, 404);
  assert.equal((await off.call("GET", "/api/demo/journey")).status, 404);
  const hosted = setup({ PUBLIC_URL: "https://dictora.example", DEMO_ADMIN_CODE: "letmein-123" });
  const denied = await hosted.call("POST", STEP);
  assert.equal(denied.status, 403);
  assert.equal(denied.json.error.code, "admin_only");
  assert.equal((await hosted.call("POST", STEP, { "x-demo-admin": "wrong" })).status, 403);
  assert.equal(atBanyan(hosted).length, 0, "nothing written");
  assert.equal((await hosted.call("GET", "/api/demo/journey")).status, 200, "the status is read-only");
  assert.equal((await hosted.call("POST", STEP, { "x-demo-admin": "letmein-123" })).status, 200);
  assert.equal(atBanyan(hosted).length, 2);
  const noCode = setup({ RAILWAY_PUBLIC_DOMAIN: "dictora.up.railway.app" });
  assert.equal((await noCode.call("POST", STEP, { "x-demo-admin": "" })).status, 403);
});

test("CH-16.R2.7: without the demo cast, After surgery asks for a reset", async () => {
  const s = setup({}, { seed: false });
  const res = await s.call("POST", STEP);
  assert.equal(res.status, 409);
  assert.equal(res.json.error.code, "demo_patient_missing");
});

test("CH-16.R1.2: the journey seed removes the step's visits; a reset gives the start state", async () => {
  const s = setup();
  await s.call("POST", STEP);
  seedFeatures(s.db);
  assert.equal(atBanyan(s).length, 0);
  assert.equal(JourneyStatus.parse((await s.call("GET", "/api/demo/journey")).json).afterSurgery.done, false);
  await s.call("POST", STEP);
  resetDemo(s);
  assert.equal(atBanyan(s).length, 0);
  assert.equal(herVisits(s).length, 3);
});

test("CH-16: the discharge prescription names hospital-list medicines, and apixaban kept as said", () => {
  for (const r of DISCHARGE_VISIT.note.plan.rx) {
    if (r.formularyId) assert.ok(FORMULARY_BY_ID.has(r.formularyId), r.formularyId);
    else assert.deepEqual([r.generic, r.overrides[0]?.kind], ["Apixaban", "not_in_formulary"]);
  }
  assert.equal(PLANNING_VISIT.note.plan.rx.length, 0, "the planning visit prescribes nothing");
});

/** Her phone: signed in with the demo code; keeps the session cookie. */
async function herPhone(s: Setup) {
  const jar = new Map<string, string>();
  const send = async (method: string, path: string, body?: unknown) => {
    const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await s.app.request(path, {
      method,
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const line of res.headers.getSetCookie()) {
      const pair = line.split(";")[0]!;
      jar.set(pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1));
    }
    return { status: res.status, json: (await res.json()) as any };
  };
  const otp = await send("POST", "/api/auth/otp", { phone: MEENAKSHI.phone });
  assert.equal(
    (await send("POST", "/api/auth/verify", { phone: MEENAKSHI.phone, code: otp.json.demoCode })).status,
    200,
  );
  return send;
}

test("CH-16 D5: her forwarded question goes to Dr Ananya before After surgery, to Dr Vikram after it", async () => {
  const s = setup();
  const her = await herPhone(s);
  const ask = async (text: string) => {
    const r = await her("POST", `/api/me/patients/${MEENAKSHI.patientId}/ask?lang=en-IN`, {
      text,
      method: "typed",
    });
    assert.equal(r.json.question.status, "forwarded", text);
    return createThread(s.db).children(r.json.question.id, "forward")[0]!.doctor?.id;
  };
  assert.equal(await ask("Can I take my old pain tablet?"), "d-default", "the GP who stopped diclofenac");
  assert.equal((await s.call("POST", STEP)).status, 200);
  // The newest visit whose prescription names the medicine: his discharge (paracetamol, tramadol, apixaban).
  assert.equal(await ask("Can I take my old pain tablet?"), VIKRAM.id);
  assert.equal(await ask("Can I stop the blood thinner?"), VIKRAM.id);
});
