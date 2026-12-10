import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "./config.ts";
import { openDb } from "./db/connection.ts";
import { createRepos, todayIst } from "./db/repos.ts";
import { seedIfEmpty } from "./db/seed.ts";
import { loadPrompts } from "./ai/prompts.ts";
import { createApp } from "./app.ts";
import { DEMO, renderTranscript } from "../shared/demo/script.ts";
import { applyPatch, type StageResponse } from "../shared/clinical/stage-patch.ts";
import type { ConsultationNote } from "../shared/schemas/note.ts";
import type { Speech } from "./speech.ts";

function setup(env: Record<string, string> = {}, deps: { speech?: Speech } = {}) {
  const cfg = loadConfig({
    DATA_DIR: ":memory:",
    DEMO_MODE: "on",
    ...env,
  } as NodeJS.ProcessEnv);
  const db = openDb(":memory:");
  const repos = createRepos(db);
  seedIfEmpty({ cfg, db, repos });
  const app = createApp(
    { cfg, db, repos, llm: null, speech: deps.speech ?? null, prompts: loadPrompts() },
    { distDir: "__none__", ready: () => true },
  );
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await app.request(path, {
      method,
      headers: { "content-type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as any };
  };
  return { cfg, repos, call, app };
}

async function consent(call: ReturnType<typeof setup>["call"], visitId: string) {
  const r = await call("POST", `/api/visits/${visitId}/consent`, {
    given: true,
    method: "tap",
    language: "hi-IN",
    transcript: null,
  });
  assert.equal(r.status, 200, JSON.stringify(r.json));
}

async function newRamesh(call: ReturnType<typeof setup>["call"]) {
  const look = await call("POST", "/api/patients/lookup", { phone: "9845012345" });
  assert.equal(look.json.matches.length, 1);
  assert.ok(look.json.matches[0].lastVisit, "returning patient has a last visit");
  const visit = await call("POST", "/api/visits", {
    patientId: look.json.matches[0].patient.id,
    tokenNo: 14,
  });
  assert.equal(visit.status, 201);
  await call("POST", `/api/visits/${visit.json.id}/start`);
  return visit.json.id as string;
}

test("queue is seeded with stats", async () => {
  const { call } = setup();
  const q = await call("GET", "/api/queue");
  assert.equal(q.status, 200);
  // Default: every day's visits, newest day first; the stats are today's (BUG-089). Seven Round 2
  // visits, and Meenakshi's three at the same hospital (CH-09.R7).
  assert.equal(q.json.visits.length, 10);
  assert.equal(q.json.stats.done, 2);
  assert.equal(q.json.stats.waiting, 3);
  assert.ok(q.json.stats.avgConsultSec > 0);
  const dates = q.json.visits.map((r: { visit: { visitDate: string } }) => r.visit.visitDate);
  assert.deepEqual(dates, [...dates].sort().reverse());
  assert.equal(dates[0], q.json.date);

  const today = await call("GET", `/api/queue?date=${q.json.date}`);
  assert.equal(today.json.visits.length, 5);
  assert.equal(today.json.stats.done, 2);
  assert.equal(today.json.stats.waiting, 3);
});

test("demo flow: structure, gate, fix, read back, confirm", async () => {
  const { call } = setup();
  const visitId = await newRamesh(call);
  const loaded = await call("GET", `/api/visits/${visitId}`);
  let note: ConsultationNote = loaded.json.note;
  let version: number = loaded.json.version;
  const patient = { allergies: loaded.json.patient.allergies as string[] };

  const apply = async (stage: string, text: string) => {
    const r = await call("POST", "/api/ai/structure", { visitId, stage, text, scripted: true });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const res = r.json as StageResponse;
    note = applyPatch(note, res.patch, patient).note;
    const put = await call("PUT", `/api/visits/${visitId}/note`, { note, version });
    assert.equal(put.status, 200, JSON.stringify(put.json));
    version = put.json.version;
    return res;
  };

  await consent(call, visitId); // the tour asks for consent before the conversation
  const qa = await apply("qa", renderTranscript(DEMO.talk));
  assert.equal(qa.mode, "scripted");
  assert.equal(note.qa.length, 4);
  await apply("findings", DEMO.examine);
  assert.equal(note.findings.vitals.bpSystolic, 140);
  await apply("diagnosis", DEMO.diagnose);
  assert.equal(note.diagnosis.length, 2);
  await apply("plan", DEMO.plan);
  assert.equal(note.plan.rx.length, 2);
  assert.equal(note.plan.investigations.length, 2);
  assert.equal(note.plan.nursing.length, 1);
  const cet = note.plan.rx.find((r) => r.generic === "Cetirizine")!;
  assert.deepEqual(
    cet.flags.map((f) => f.field),
    ["dose", "duration"],
  );

  const blocked = await call("POST", `/api/visits/${visitId}/confirm`, {});
  assert.equal(blocked.status, 422);
  assert.ok(blocked.json.error.blocking.length >= 3);

  await apply("plan", DEMO.allergyTry);
  const amox = note.plan.rx.find((r) => r.generic === "Amoxicillin")!;
  assert.equal(amox.flags.find((f) => f.kind === "allergy")?.severity, "red");
  note.plan.rx = note.plan.rx.filter((r) => r.id !== amox.id);

  await apply("plan", DEMO.fix);
  assert.equal(note.plan.rx.length, 2, "fix merges into the existing Cetirizine row");
  assert.equal(note.plan.rx.find((r) => r.generic === "Cetirizine")!.flags.length, 0);

  for (const rx of note.plan.rx) rx.readBack = "confirmed";
  const put = await call("PUT", `/api/visits/${visitId}/note`, { note, version });
  version = put.json.version;

  const stale = await call("PUT", `/api/visits/${visitId}/note`, { note, version: version - 1 });
  assert.equal(stale.status, 409);

  const key = "k-123";
  const ok = await call("POST", `/api/visits/${visitId}/confirm`, {}, { "idempotency-key": key });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(ok.json.visit.status, "done");
  const again = await call("POST", `/api/visits/${visitId}/confirm`, {}, { "idempotency-key": key });
  assert.equal(again.status, 200);

  const nursing = await call("GET", "/api/nursing");
  assert.equal(nursing.json.tasks.filter((t: any) => t.tokenNo === 14).length, 1);

  const instr = await call("POST", "/api/ai/instructions", { visitId, language: "hi-IN" });
  assert.match(instr.json.text, /PARACETAMOL 650/);
  assert.match(instr.json.text, /सुबह और रात/);

  const share = await call("GET", `/api/share/${ok.json.shareCode}`);
  assert.equal(share.json.firstName, "Ramesh");
  assert.ok(share.json.instructions["hi-IN"]);
  // BUG-007: the take-home page gets no internal IDs or contact details.
  const allowed = [
    "firstName",
    "tokenNo",
    "date",
    "language",
    "languages",
    "clinic",
    "doctor",
    "instructions",
    "rx",
  ];
  assert.deepEqual(
    Object.keys(share.json).filter((k) => !allowed.includes(k)),
    [],
  );
  assert.doesNotMatch(JSON.stringify(share.json), new RegExp(`${visitId}|9845012345`));
  const ta = await call("GET", `/api/share/${ok.json.shareCode}/instructions?lang=ta-IN`);
  assert.equal(ta.status, 200);
  assert.ok(ta.json.text.length > 20);
  assert.equal(ta.json.cached, false);
  const again2 = await call("GET", `/api/share/${ok.json.shareCode}/instructions?lang=ta-IN`);
  assert.equal(again2.json.cached, true);
  assert.equal((await call("GET", "/api/share/NOPE123456/instructions?lang=hi-IN")).status, 404);
});

test("BUG-007: instructions by code need a confirmed note", async () => {
  const { call, repos } = setup();
  const visitId = await newRamesh(call);
  repos.db.prepare("UPDATE visit SET share_code = 'TESTCODE01' WHERE id = ?").run(visitId);
  const r = await call("GET", "/api/share/TESTCODE01/instructions?lang=hi-IN");
  assert.equal(r.status, 409);
  // The page promises "valid for 30 days".
  repos.db.prepare("UPDATE visit SET confirmed_at = '2020-01-01T00:00:00.000Z' WHERE id = ?").run(visitId);
  const old = await call("GET", "/api/share/TESTCODE01");
  assert.equal(old.status, 404);
  assert.equal(old.json.error.code, "expired");
});

test("token conflict and bad body", async () => {
  const { call } = setup();
  const p = await call("POST", "/api/patients", {
    name: "Arjun Mehta",
    ageYears: 33,
    sex: "M",
    phone: "9000000017",
    preferredLanguage: "hi-IN",
  });
  assert.equal(p.status, 201);
  const conflict = await call("POST", "/api/visits", { patientId: p.json.id, tokenNo: 13 });
  assert.equal(conflict.status, 409);
  const bad = await call("POST", "/api/patients", { name: "" });
  assert.equal(bad.status, 400);
  assert.ok(bad.json.error.hint);
});

test("patient PATCH changes only the fields sent", async () => {
  const { call } = setup();
  const look = await call("POST", "/api/patients/lookup", { phone: "9845012345" });
  const p = look.json.matches[0].patient;
  await call("PATCH", `/api/patients/${p.id}`, { preferredLanguage: "ta-IN", chronic: ["Hypertension"] });
  const after = await call("PATCH", `/api/patients/${p.id}`, { allergies: ["penicillin", "sulfa"] });
  assert.equal(after.json.preferredLanguage, "ta-IN");
  assert.deepEqual(after.json.chronic, ["Hypertension"]);
  assert.deepEqual(after.json.allergies, ["penicillin", "sulfa"]);
});

test("keys: every key comes from the environment; zero keys means rules + browser mic (BUG-001)", () => {
  const none = loadConfig({} as NodeJS.ProcessEnv);
  assert.equal(none.llmMode, "rules");
  assert.equal(none.sttProvider, "browser");
  assert.equal(none.tts, false);
  assert.deepEqual(none.deprecated, []);
  const withKey = loadConfig({ GEMINI_API_KEY: "test-key" } as NodeJS.ProcessEnv);
  assert.equal(withKey.llmMode, "live");
  const speech = loadConfig({ SPEECH_API_KEY: "test-speech-key" } as NodeJS.ProcessEnv);
  assert.equal(speech.sttProvider, "cloud");
  assert.equal(speech.tts, true);
  // The old switch no longer brings back a committed key: it is ignored and reported.
  const legacy = loadConfig({ USE_BUILTIN_KEYS: "on" } as NodeJS.ProcessEnv);
  assert.equal(legacy.sttProvider, "browser");
  assert.deepEqual(legacy.deprecated, ["USE_BUILTIN_KEYS"]);
});

test("config: on/off and mode values are case-insensitive (BUG-081)", () => {
  const c = loadConfig({
    DEMO_MODE: "OFF",
    TTS: " On ",
    LLM_MODE: "Scripted",
    STT_PROVIDER: "BROWSER",
    LLM_THINKING: "Medium",
  } as NodeJS.ProcessEnv);
  assert.equal(c.DEMO_MODE, false);
  assert.equal(c.TTS, true);
  assert.equal(c.llmMode, "scripted");
  assert.equal(c.sttProvider, "browser");
  assert.equal(c.LLM_THINKING, "medium");
  assert.equal(loadConfig({ DEMO_MODE: "ON" } as NodeJS.ProcessEnv).DEMO_MODE, true);
});

test("judge tour never deletes a visit; a second tour gets a free token (BUG-064, BUG-015)", async () => {
  const { call } = setup();
  const first = await call("POST", "/api/demo/tour");
  assert.equal(first.status, 200);
  assert.equal(first.json.patient.phone, "9845012345");
  assert.deepEqual(first.json.patient.allergies, ["penicillin"]);
  assert.equal(first.json.tokenNo, 14);
  const v1 = await call("POST", "/api/visits", {
    patientId: first.json.patient.id,
    tokenNo: first.json.tokenNo,
  });
  assert.equal(v1.status, 201);
  const second = await call("POST", "/api/demo/tour");
  assert.equal(second.json.tokenNo, 901, "token 14 is taken, so the next tour uses 901");
  const v2 = await call("POST", "/api/visits", {
    patientId: second.json.patient.id,
    tokenNo: second.json.tokenNo,
  });
  assert.equal(v2.status, 201);
  assert.equal(
    (await call("GET", `/api/visits/${v1.json.id}`)).status,
    200,
    "the first tour's visit survives",
  );
});

test("demo reset needs the admin code on a hosted deployment (BUG-064)", async () => {
  const local = setup();
  assert.equal((await local.call("POST", "/api/demo/reset")).status, 200);
  const hosted = setup({ PUBLIC_URL: "https://dictora.example", DEMO_ADMIN_CODE: "letmein-123" });
  const config = await hosted.call("GET", "/api/config");
  assert.equal(config.json.hosted, true);
  const denied = await hosted.call("POST", "/api/demo/reset");
  assert.equal(denied.status, 403);
  assert.equal(denied.json.error.code, "admin_only");
  assert.equal(
    (await hosted.call("POST", "/api/demo/reset", undefined, { "x-demo-admin": "wrong" })).status,
    403,
  );
  assert.equal(
    (await hosted.call("POST", "/api/demo/reset", undefined, { "x-demo-admin": "letmein-123" })).status,
    200,
  );
  const noCode = setup({ RAILWAY_PUBLIC_DOMAIN: "dictora.up.railway.app" });
  assert.equal((await noCode.call("POST", "/api/demo/reset", undefined, { "x-demo-admin": "" })).status, 403);
});

test("BUG-008: confirming an empty note returns 422 empty_note", async () => {
  const { call } = setup();
  const visitId = await newRamesh(call);
  const r = await call("POST", `/api/visits/${visitId}/confirm`, {});
  assert.equal(r.status, 422);
  assert.deepEqual(
    r.json.error.blocking.map((b: { kind: string }) => b.kind),
    ["empty_note"],
  );
});

test("BUG-003: the patient's conversation needs consent; the doctor's dictation does not", async () => {
  const { call } = setup();
  const visitId = await newRamesh(call);
  const structure = (stage: string, text: string) =>
    call("POST", "/api/ai/structure", { visitId, stage, text, scripted: true, source: "scripted" });

  const qa = await structure("qa", renderTranscript(DEMO.talk));
  assert.equal(qa.status, 409);
  assert.equal(qa.json.error.code, "consent_required");
  const seg = await call("POST", `/api/visits/${visitId}/segments`, [
    {
      stage: "talk",
      speaker: "patient",
      lang: "hi-IN",
      text: "बुखार है",
      source: "typed",
      confidence: null,
      at: new Date().toISOString(),
    },
  ]);
  assert.equal(seg.status, 409);
  assert.equal((await structure("findings", DEMO.examine)).status, 200);

  await consent(call, visitId);
  assert.equal((await structure("qa", renderTranscript(DEMO.talk))).status, 200);
  const seg2 = await call("POST", `/api/visits/${visitId}/segments`, [
    {
      stage: "talk",
      speaker: "patient",
      lang: "hi-IN",
      text: "बुखार है",
      source: "typed",
      confidence: null,
      at: new Date().toISOString(),
    },
  ]);
  assert.equal(seg2.status, 200);
});

test("BUG-003 / BUG-028: a confirmed visit keeps its consent and takes no more filing", async () => {
  const { call } = setup();
  const visitId = await newRamesh(call);
  await consent(call, visitId);
  const loaded = await call("GET", `/api/visits/${visitId}`);
  const res = await call("POST", "/api/ai/structure", {
    visitId,
    stage: "diagnosis",
    text: DEMO.diagnose,
    scripted: true,
    source: "scripted",
  });
  const note = applyPatch(loaded.json.note, res.json.patch, { allergies: [] }).note;
  await call("PUT", `/api/visits/${visitId}/note`, { note, version: loaded.json.version });
  assert.equal((await call("POST", `/api/visits/${visitId}/confirm`, {})).status, 200);

  const again = await call("POST", `/api/visits/${visitId}/consent`, {
    given: false,
    method: "tap",
    language: "hi-IN",
    transcript: null,
  });
  assert.equal(again.status, 409);
  const late = await call("POST", "/api/ai/structure", {
    visitId,
    stage: "plan",
    text: DEMO.plan,
    scripted: true,
    source: "scripted",
  });
  assert.equal(late.status, 423);
  assert.equal(late.json.error.code, "locked");
});

test("BUG-003: conversation audio for a visit needs consent", async () => {
  const heard: string[] = [];
  const speech: Speech = {
    async transcribe(_audio, mode) {
      heard.push(mode);
      return { text: "हाँ", english: "yes", lang: "hi-IN" };
    },
    async translate(text) {
      return text;
    },
    async speak() {
      return [];
    },
  };
  const { call, app } = setup({}, { speech });
  const visitId = await newRamesh(call);
  const send = (query: string) =>
    app.request(`/api/speech/transcribe?${query}`, {
      method: "POST",
      headers: { "content-type": "audio/wav" },
      body: new Uint8Array(4000),
    });
  assert.equal((await send(`mode=conversation&lang=hi-IN&visitId=${visitId}`)).status, 409);
  assert.equal((await send(`mode=dictation&lang=en-IN&visitId=${visitId}`)).status, 200);
  // The consent answer itself is heard without a visit ID.
  assert.equal((await send("mode=conversation&lang=hi-IN")).status, 200);
  await consent(call, visitId);
  assert.equal((await send(`mode=conversation&lang=hi-IN&visitId=${visitId}`)).status, 200);
  assert.deepEqual(heard, ["dictation", "conversation", "conversation"]);
});

test("BUG-070: allergy overrides need a reason, and a refused confirm writes no override audit", async () => {
  const { call, repos } = setup();
  const visitId = await newRamesh(call);
  const loaded = await call("GET", `/api/visits/${visitId}`);
  const res = await call("POST", "/api/ai/structure", {
    visitId,
    stage: "plan",
    text: DEMO.allergyTry,
    scripted: true,
    source: "scripted",
  });
  const note = applyPatch(loaded.json.note, res.json.patch, {
    allergies: loaded.json.patient.allergies,
  }).note;
  await call("PUT", `/api/visits/${visitId}/note`, { note, version: loaded.json.version });
  const amox = note.plan.rx[0]!;
  const flag = amox.flags.find((f) => f.kind === "allergy")!;
  const override = (reason: string) => ({
    overrides: [{ itemId: amox.id, override: { kind: "allergy", field: "drug", reason, value: flag.key } }],
  });
  assert.equal((await call("POST", `/api/visits/${visitId}/confirm`, override("ok"))).status, 400);
  // A real reason clears the allergy flag, but read-back is still pending: 422, and no audit row.
  const refused = await call("POST", `/api/visits/${visitId}/confirm`, override("tolerated it last year"));
  assert.equal(refused.status, 422);
  assert.ok(!refused.json.error.blocking.some((b: { kind: string }) => b.kind === "allergy"));
  const audits = repos.db
    .prepare("SELECT COUNT(*) AS n FROM audit_event WHERE visit_id = ? AND type = 'override'")
    .get(visitId) as { n: number };
  assert.equal(audits.n, 0);
});

test("BUG-084: oversized bodies get 413 before they are buffered", async () => {
  const { app } = setup();
  const audio = await app.request("/api/speech/transcribe?mode=dictation&lang=en-IN", {
    method: "POST",
    headers: { "content-type": "audio/wav" },
    body: new Uint8Array(3_000_000),
  });
  assert.equal(audio.status, 413);
  assert.equal(((await audio.json()) as any).error.code, "payload_too_large");
  const note = await app.request("/api/visits/x/note", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ note: { pad: "x".repeat(600 * 1024) }, version: 1 }),
  });
  assert.equal(note.status, 413);
});

test("BUG-086: other sites cannot change data", async () => {
  const { app } = setup();
  const reset = (headers: Record<string, string>) =>
    app.request("/api/demo/reset", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
    });
  assert.equal((await reset({ "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal((await reset({ origin: "https://evil.example" })).status, 403);
  assert.equal((await reset({ origin: "null" })).status, 403);
  const form = await app.request("/api/demo/reset", {
    method: "POST",
    headers: { "content-type": "text/plain" },
    body: "x",
  });
  assert.equal(form.status, 415);
  // Dictora's own pages (and the local Vite dev proxy) still work.
  assert.equal((await reset({ origin: "http://localhost", host: "localhost" })).status, 200);
  assert.equal(
    (await reset({ origin: "http://localhost:5173", "sec-fetch-site": "same-origin" })).status,
    200,
  );
});

test("BUG-086: a hosted deployment accepts only its own origin", async () => {
  const { app } = setup({ PUBLIC_URL: "https://dictora.example.app", DEMO_ADMIN_CODE: "team-code" });
  const tour = (headers: Record<string, string>) =>
    app.request("/api/demo/tour", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
    });
  assert.equal((await tour({ origin: "http://localhost:5173" })).status, 403);
  assert.equal((await tour({ origin: "https://dictora.example.app", host: "internal:8080" })).status, 200);
  const page = await app.request("/api/config");
  assert.match(page.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/);
  assert.equal(page.headers.get("x-frame-options"), "DENY");
  assert.match(page.headers.get("strict-transport-security") ?? "", /max-age/);
});

test("BUG-089: stats are today's, and a visit left waiting on an earlier day becomes a no-show", async () => {
  const { call, repos } = setup();
  const before = await call("GET", "/api/queue");
  const patientId = before.json.visits[0].patient.id as string;
  const yesterday = todayIst(new Date(Date.now() - 86_400_000));
  const old = repos.visits.create(patientId, 77, yesterday);
  assert.equal(old.status, "waiting");

  const q = await call("GET", "/api/queue");
  const row = q.json.visits.find((r: { visit: { id: string } }) => r.visit.id === old.id);
  assert.equal(row.visit.status, "no_show");
  assert.equal(q.json.stats.waiting, 3, "only today's waiting patients count");
  assert.equal(q.json.stats.done, 2);
  const day = await call("GET", `/api/queue?date=${yesterday}`);
  assert.equal(day.json.stats.waiting, 0);
});

test("BUG-100: one unreadable note fails only its own visit", async () => {
  const { call, repos } = setup();
  const board = await call("GET", "/api/pharmacy");
  assert.equal(board.status, 200);
  assert.ok(board.json.rows.length >= 2, "two visits were confirmed today");
  const [bad, good] = board.json.rows as { visit: { id: string; patientId: string } }[];
  const stored = repos.notes.get(bad!.visit.id)!.note;
  // A decimal SpO2, as an LLM could write before BUG-079 was fixed.
  const broken = {
    ...stored,
    findings: { ...stored.findings, vitals: { ...stored.findings.vitals, spo2: 97.5 } },
  };
  repos.db
    .prepare("UPDATE note SET data_json = ? WHERE visit_id = ?")
    .run(JSON.stringify(broken), bad!.visit.id);

  const after = await call("GET", "/api/pharmacy");
  assert.equal(after.status, 200);
  const ids = after.json.rows.map((r: { visit: { id: string } }) => r.visit.id);
  assert.ok(!ids.includes(bad!.visit.id) && ids.includes(good!.visit.id));

  const one = await call("GET", `/api/visits/${bad!.visit.id}`);
  assert.equal(one.status, 500);
  assert.equal(one.json.error.code, "note_corrupt");
  assert.equal((await call("GET", `/api/visits/${good!.visit.id}`)).status, 200);

  // A patient whose last confirmed note is unreadable can still be found.
  const look = await call("POST", "/api/patients/lookup", { phone: "9845012345" });
  const ramesh = look.json.matches[0];
  const last = repos.visits.lastConfirmed(ramesh.patient.id, todayIst())!;
  repos.db.prepare("UPDATE note SET data_json = '{oops' WHERE visit_id = ?").run(last.visit.id);
  const again = await call("POST", "/api/patients/lookup", { phone: "9845012345" });
  assert.equal(again.status, 200);
  assert.equal(again.json.matches[0].lastVisit, null);
});

test("BUG-041 / BUG-082: every AI route is limited, and a rotating X-Forwarded-For doesn't reset it", async () => {
  const { call } = setup();
  for (let i = 0; i < 40; i++) {
    const r = await call(
      "POST",
      "/api/ai/quick-add",
      { text: "token 5 Asha 30 female" },
      {
        "x-forwarded-for": `10.0.0.${i}`,
      },
    );
    assert.equal(r.status, 200, JSON.stringify(r.json));
  }
  const over = await call(
    "POST",
    "/api/ai/quick-add",
    { text: "token 5 Asha 30 female" },
    {
      "x-forwarded-for": "10.0.1.99",
    },
  );
  assert.equal(over.status, 429);
  assert.equal(over.json.error.code, "rate_limited");
  // The instructions route shares the same AI budget.
  const q = await call("GET", "/api/queue");
  const visitId = q.json.visits[0].visit.id as string;
  const ins = await call("POST", "/api/ai/instructions", { visitId, language: "hi-IN" });
  assert.equal(ins.status, 429);
});

test("share links come from one public address: PUBLIC_URL, then Railway's domain, else none (BUG-042)", async () => {
  const railway = setup({ RAILWAY_PUBLIC_DOMAIN: "dictora-production.up.railway.app" });
  assert.equal(
    (await railway.call("GET", "/api/config")).json.publicUrl,
    "https://dictora-production.up.railway.app",
  );
  const custom = setup({ PUBLIC_URL: "https://dictora.example", RAILWAY_PUBLIC_DOMAIN: "x.up.railway.app" });
  assert.equal((await custom.call("GET", "/api/config")).json.publicUrl, "https://dictora.example");
  // Locally the browser uses the address it opened the app with (src/lib/share-link.ts).
  assert.equal((await setup().call("GET", "/api/config")).json.publicUrl, null);
});

// ---------------------------------------------------------------- CH-04 server fix batch

type FakeLlm = Parameters<typeof createApp>[0]["llm"];

/** Like setup(), but in live mode with a fake LLM (no key, no network). */
function setupLive(llm: FakeLlm, env: Record<string, string> = {}) {
  const cfg = loadConfig({
    DATA_DIR: ":memory:",
    DEMO_MODE: "on",
    LLM_MODE: "live",
    ...env,
  } as NodeJS.ProcessEnv);
  const db = openDb(":memory:");
  const repos = createRepos(db);
  seedIfEmpty({ cfg, db, repos });
  const app = createApp(
    { cfg, db, repos, llm, speech: null, prompts: loadPrompts() },
    { distDir: "__none__", ready: () => true },
  );
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await app.request(path, {
      method,
      headers: { "content-type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as any };
  };
  return { cfg, repos, call, app };
}

/** Files the demo diagnosis (doctor's dictation: no consent needed) and saves it; returns the new version. */
async function fileDiagnosis(call: ReturnType<typeof setup>["call"], visitId: string): Promise<number> {
  const loaded = await call("GET", `/api/visits/${visitId}`);
  const res = await call("POST", "/api/ai/structure", {
    visitId,
    stage: "diagnosis",
    text: DEMO.diagnose,
    scripted: true,
    source: "scripted",
  });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  const note = applyPatch(loaded.json.note, res.json.patch, { allergies: [] }).note;
  const put = await call("PUT", `/api/visits/${visitId}/note`, { note, version: loaded.json.version });
  assert.equal(put.status, 200, JSON.stringify(put.json));
  return put.json.version as number;
}

test("BUG-097: speech provider errors keep their meaning (429, 503, 502)", async () => {
  const { SpeechError } = await import("./speech.ts");
  let next: Error = new Error("unset");
  const speech: Speech = {
    async transcribe() {
      throw next;
    },
    async translate() {
      throw next;
    },
    async speak() {
      throw next;
    },
  };
  const { app } = setup({}, { speech });
  const translate = async () => {
    const res = await app.request("/api/speech/translate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "Take one tablet.", from: "en-IN", to: "hi-IN" }),
    });
    return { res, json: (await res.json()) as any };
  };

  next = new SpeechError("speech service 429", 429, "busy", 7);
  const busy = await translate();
  assert.equal(busy.res.status, 429);
  assert.equal(busy.json.error.code, "speech_busy");
  assert.equal(busy.res.headers.get("retry-after"), "7");
  assert.ok(busy.json.error.hint);

  next = new SpeechError("speech service 401", 401, "auth");
  const auth = await translate();
  assert.equal(auth.res.status, 503);
  assert.equal(auth.json.error.code, "speech_unavailable");

  for (const err of [
    new SpeechError("speech service 500", 500, "upstream"),
    new SpeechError("timed out", null, "timeout"),
    new SpeechError("not JSON", 200, "bad_response"),
    new SpeechError("connection failed", null, "connection"),
  ]) {
    next = err;
    const r = await translate();
    assert.equal(r.res.status, 502, err.kind);
    assert.equal(r.json.error.code, "speech_failed", err.kind);
  }

  // Transcribe maps the same way; with no Retry-After from the provider a default is sent.
  next = new SpeechError("speech service 429", 429, "busy", null);
  const audio = await app.request("/api/speech/transcribe?mode=dictation&lang=en-IN", {
    method: "POST",
    headers: { "content-type": "audio/wav" },
    body: new Uint8Array(4000),
  });
  assert.equal(audio.status, 429);
  assert.ok(Number(audio.headers.get("retry-after")) > 0);
});

test("BUG-076: patient instructions are made only from a confirmed note", async () => {
  const { call } = setup();
  const visitId = await newRamesh(call);
  await fileDiagnosis(call, visitId);
  const early = await call("POST", "/api/ai/instructions", { visitId, language: "hi-IN" });
  assert.equal(early.status, 409);
  assert.equal(early.json.error.code, "not_confirmed");
  assert.ok(early.json.error.hint);
  assert.equal((await call("POST", `/api/visits/${visitId}/confirm`, {})).status, 200);
  assert.equal((await call("POST", "/api/ai/instructions", { visitId, language: "hi-IN" })).status, 200);
});

test("BUG-077: confirming a visit that was never started records no consult time", async () => {
  const { call } = setup();
  const look = await call("POST", "/api/patients/lookup", { phone: "9845012345" });
  const visit = await call("POST", "/api/visits", {
    patientId: look.json.matches[0].patient.id,
    tokenNo: 14,
  });
  const visitId = visit.json.id as string; // still waiting: never started
  const before = (await call("GET", `/api/queue?date=${todayIst()}`)).json.stats;
  await fileDiagnosis(call, visitId);
  const ok = await call("POST", `/api/visits/${visitId}/confirm`, {});
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(ok.json.visit.status, "done");
  assert.equal(ok.json.visit.durationSeconds, null);
  const after = (await call("GET", `/api/queue?date=${todayIst()}`)).json.stats;
  assert.equal(after.done, before.done + 1);
  assert.equal(after.avgConsultSec, before.avgConsultSec, "no made-up 1-second consult in the average");
  assert.equal(after.minutesSavedToday, before.minutesSavedToday);

  // A started visit still records its time.
  const started = await call("POST", "/api/visits", {
    patientId: look.json.matches[0].patient.id,
    tokenNo: 902,
  });
  await call("POST", `/api/visits/${started.json.id}/start`);
  await fileDiagnosis(call, started.json.id);
  const timed = await call("POST", `/api/visits/${started.json.id}/confirm`, {});
  assert.ok(timed.json.visit.durationSeconds >= 1);
});

test("BUG-091: confirm with a version refuses a note that changed since", async () => {
  const { call } = setup();
  const visitId = await newRamesh(call);
  const version = await fileDiagnosis(call, visitId);
  const stale = await call("POST", `/api/visits/${visitId}/confirm`, { version: version - 1 });
  assert.equal(stale.status, 409);
  assert.equal(stale.json.error.code, "version_conflict");
  assert.equal(stale.json.error.version, version);
  assert.match(stale.json.error.message, /changed/);
  assert.ok(stale.json.error.hint);
  assert.equal((await call("GET", `/api/visits/${visitId}`)).json.locked, false, "nothing was confirmed");

  const key = { "idempotency-key": "confirm-v" };
  const ok = await call("POST", `/api/visits/${visitId}/confirm`, { version }, key);
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  // A retried confirm gets the same answer, although confirming moved the version on.
  const retry = await call("POST", `/api/visits/${visitId}/confirm`, { version }, key);
  assert.equal(retry.status, 200);
  assert.equal(retry.json.shareCode, ok.json.shareCode);
});

test("BUG-099: two languages generated at once both stay cached", async () => {
  const speech: Speech = {
    async transcribe() {
      throw new Error("unused");
    },
    async translate(text) {
      await new Promise((r) => setTimeout(r, 20)); // both requests read the note before either writes
      return text;
    },
    async speak() {
      return [];
    },
  };
  const { call, repos } = setup({}, { speech });
  const visitId = await newRamesh(call);
  await fileDiagnosis(call, visitId);
  assert.equal((await call("POST", `/api/visits/${visitId}/confirm`, {})).status, 200);
  const [hi, ta] = await Promise.all([
    call("POST", "/api/ai/instructions", { visitId, language: "hi-IN" }),
    call("POST", "/api/ai/instructions", { visitId, language: "ta-IN" }),
  ]);
  assert.equal(hi.status, 200);
  assert.equal(ta.status, 200);
  const cached = repos.notes.get(visitId)!.note.patientInstructions;
  assert.deepEqual(Object.keys(cached).sort(), ["hi-IN", "ta-IN"]);
});

test("BUG-099: a visit and its note are created together or not at all", () => {
  const { repos } = setup();
  const patientId = (repos.db.prepare("SELECT id FROM patient LIMIT 1").get() as { id: string }).id;
  repos.db.exec(
    "CREATE TRIGGER no_note BEFORE INSERT ON note BEGIN SELECT RAISE(ABORT, 'note insert failed'); END;",
  );
  assert.throws(() => repos.visits.create(patientId, 555, todayIst()), /note insert failed/);
  assert.equal(repos.visits.byToken(todayIst(), 555), null, "no visit is left without a note");
});

test("BUG-099: a batch of transcript segments is stored whole or not at all", async () => {
  const { call, repos } = setup();
  const visitId = await newRamesh(call);
  await consent(call, visitId);
  repos.db.exec(
    "CREATE TRIGGER bad_segment BEFORE INSERT ON transcript_segment WHEN NEW.text = 'boom' BEGIN SELECT RAISE(ABORT, 'segment insert failed'); END;",
  );
  const seg = (text: string) => ({
    stage: "talk",
    speaker: "patient",
    lang: "hi-IN",
    text,
    source: "typed",
    confidence: null,
    at: new Date().toISOString(),
  });
  const r = await call("POST", `/api/visits/${visitId}/segments`, [seg("बुखार है"), seg("boom")]);
  assert.equal(r.status, 500);
  const n = repos.db
    .prepare("SELECT COUNT(*) AS n FROM transcript_segment WHERE visit_id = ?")
    .get(visitId) as {
    n: number;
  };
  assert.equal(n.n, 0, "the first segment was rolled back too");
});

test("BUG-099: deleting a visit removes all of its rows or none", () => {
  const { repos } = setup();
  const done = repos.db.prepare("SELECT id FROM visit WHERE status = 'done' LIMIT 1").get() as { id: string };
  repos.db.exec(
    "CREATE TRIGGER keep_visit BEFORE DELETE ON visit BEGIN SELECT RAISE(ABORT, 'visit delete failed'); END;",
  );
  assert.throws(() => repos.visits.deleteVisit(done.id), /visit delete failed/);
  assert.ok(repos.notes.get(done.id), "the note is still there");
  const audits = repos.db
    .prepare("SELECT COUNT(*) AS n FROM audit_event WHERE visit_id = ?")
    .get(done.id) as {
    n: number;
  };
  assert.ok(audits.n > 0, "and so is its audit trail");
});

test("BUG-081 (a, b, c): an empty date means today; nursing filters by status; unknown task is 404", async () => {
  const { call } = setup();
  const pharmacy = await call("GET", "/api/pharmacy");
  assert.ok(pharmacy.json.rows.length >= 2);
  assert.deepEqual((await call("GET", "/api/pharmacy?date=")).json, pharmacy.json);
  const nursing = await call("GET", "/api/nursing");
  assert.equal(nursing.json.tasks.length, 1);
  assert.deepEqual((await call("GET", "/api/nursing?date=")).json, nursing.json);

  const id = nursing.json.tasks[0].id as string;
  assert.equal((await call("GET", "/api/nursing?status=pending")).json.tasks.length, 1);
  assert.equal((await call("GET", "/api/nursing?status=done")).json.tasks.length, 0);
  assert.equal((await call("POST", `/api/nursing/${id}/done`, { by: "Sister" })).status, 200);
  assert.equal((await call("GET", "/api/nursing?status=pending")).json.tasks.length, 0);
  assert.deepEqual(
    (await call("GET", "/api/nursing?status=done")).json.tasks.map((t: { id: string }) => t.id),
    [id],
  );
  assert.equal((await call("GET", "/api/nursing?status=lost")).status, 400);

  const unknown = await call("POST", "/api/nursing/no-such-task/done", { by: "Sister" });
  assert.equal(unknown.status, 404);
  assert.equal(unknown.json.error.code, "not_found");
});

test("BUG-081 (d): the audit route checks the visit and caps the payload", async () => {
  const { call } = setup();
  const visitId = await newRamesh(call);
  assert.equal(
    (await call("POST", "/api/visits/no-such-visit/audit", { type: "print", payload: {} })).status,
    404,
  );
  assert.equal(
    (await call("POST", `/api/visits/${visitId}/audit`, { type: "print", payload: { doc: "rx" } })).status,
    200,
  );
  const big = await call("POST", `/api/visits/${visitId}/audit`, {
    type: "edit",
    payload: { field: "dose", pad: "x".repeat(3000) },
  });
  assert.equal(big.status, 400);
  assert.equal(big.json.error.code, "invalid_body");
  const forged = await call("POST", `/api/visits/${visitId}/audit`, {
    type: "ai_fill",
    payload: { items: 99 },
  });
  assert.equal(forged.status, 400, "server-written event types can't be posted");
});

test("BUG-081 (e): the AI edit rate is edits over live-AI fills only", async () => {
  const { call, repos } = setup();
  const visitId = await newRamesh(call);
  // Today: two seeded confirmed visits with 6 AI-filled items each (12 in all).
  repos.audit.add(visitId, "rules_fill", { stage: "plan", items: 100 });
  repos.audit.add(visitId, "scripted_fill", { stage: "qa", items: 100 });
  for (let i = 0; i < 6; i++) repos.audit.add(visitId, "edit", { field: "dose", aiFilled: true });
  const q = await call("GET", "/api/queue");
  assert.equal(q.json.stats.aiEditRate, 0.5, "6 edits / 12 AI items; rules and demo fills are not AI");
});

test("BUG-081 (h): a new patient gets a free MRN after a patient row was deleted", async () => {
  const { call, repos } = setup();
  const make = (name: string, phone: string) =>
    call("POST", "/api/patients", { name, ageYears: 30, sex: "F", phone, preferredLanguage: "hi-IN" });
  const a = await make("Asha One", "9000000101");
  const b = await make("Asha Two", "9000000102");
  repos.db.prepare("DELETE FROM patient WHERE id = ?").run(a.json.id);
  const c = await make("Asha Three", "9000000103");
  assert.equal(c.status, 201, JSON.stringify(c.json));
  assert.notEqual(c.json.mrn, b.json.mrn);
  assert.match(c.json.mrn, /^DT-\d{6}$/);
});

test("BUG-081 (f): quick-add keeps only what the LLM read from the utterance", async () => {
  const llm = (async () => ({
    tokenNo: 5,
    name: "Asha Verma", // not said
    ageYears: 30,
    sex: "F",
    phone: null,
    abha: null,
    language: "hi-IN", // not said
  })) as unknown as FakeLlm;
  const { call } = setupLive(llm);
  const r = await call("POST", "/api/ai/quick-add", { text: "token 5, 30, female" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.fields, {
    tokenNo: 5,
    name: null,
    ageYears: 30,
    sex: "F",
    phone: null,
    abha: null,
    language: null,
  });
  assert.equal(r.json.mode, "rules", "nothing the LLM added survived");
});

test("BUG-098: /ai/instructions gives the LLM a deadline signal", async () => {
  const signals: (AbortSignal | undefined)[] = [];
  const llm = (async (args: { signal?: AbortSignal }) => {
    signals.push(args.signal);
    throw new Error("no model answered");
  }) as unknown as FakeLlm;
  const { call } = setupLive(llm);
  const visitId = await newRamesh(call);
  await fileDiagnosis(call, visitId);
  assert.equal((await call("POST", `/api/visits/${visitId}/confirm`, {})).status, 200);
  signals.length = 0;
  const r = await call("POST", "/api/ai/instructions", { visitId, language: "hi-IN" });
  assert.equal(r.status, 200);
  assert.equal(r.json.mode, "template");
  assert.equal(signals.length, 1);
  assert.ok(signals[0] instanceof AbortSignal);
  assert.equal(signals[0]!.aborted, false);
});

test("BUG-022: transcript segments come back in order, with their English, for a reloaded page", async () => {
  const { call } = setup();
  const visitId = await newRamesh(call);
  await consent(call, visitId);
  const seg = (text: string, at: string, english?: string) => ({
    stage: "talk",
    speaker: "patient",
    lang: "hi-IN",
    text,
    ...(english ? { english } : {}),
    source: "cloud",
    confidence: null,
    at,
  });
  // Sent out of order (two fire-and-forget posts can cross): the list follows the time said.
  await call("POST", `/api/visits/${visitId}/segments`, [
    seg("तीन दिन से", "2026-12-09T10:00:05.000Z", "for three days"),
  ]);
  await call("POST", `/api/visits/${visitId}/segments`, [
    seg("बुखार है", "2026-12-09T10:00:01.000Z", "I have fever"),
    { ...seg("Any cough?", "2026-12-09T10:00:09.000Z"), speaker: "doctor", lang: "en-IN" },
  ]);
  const r = await call("GET", `/api/visits/${visitId}/segments`);
  assert.equal(r.status, 200);
  assert.deepEqual(
    r.json.segments.map((s: { text: string; english: string | null; speaker: string }) => [
      s.speaker,
      s.text,
      s.english,
    ]),
    [
      ["patient", "बुखार है", "I have fever"],
      ["patient", "तीन दिन से", "for three days"],
      ["doctor", "Any cough?", null],
    ],
  );
  assert.equal((await call("GET", "/api/visits/nope/segments")).status, 404);
});

test("BUG-011: seeded visits arrive before they start, and start and finish on their own day", () => {
  const { repos } = setup();
  const rows = repos.db
    .prepare("SELECT visit_date, arrived_at, started_at, confirmed_at FROM visit WHERE status = 'done'")
    .all() as { visit_date: string; arrived_at: string; started_at: string; confirmed_at: string }[];
  assert.ok(rows.length >= 4);
  const istDay = (iso: string) => new Date(Date.parse(iso) + 5.5 * 3600_000).toISOString().slice(0, 10);
  for (const r of rows) {
    assert.ok(
      r.arrived_at < r.started_at,
      `${r.visit_date}: arrived ${r.arrived_at} after start ${r.started_at}`,
    );
    assert.ok(r.started_at < r.confirmed_at, `${r.visit_date}: confirmed before it started`);
    assert.equal(istDay(r.started_at), r.visit_date);
  }
});

test("BUG-101: stats are counted in SQL with the same rules as before", async () => {
  const { call, repos } = setup();
  const visitId = await newRamesh(call);
  const today = todayIst();
  const before = (await call("GET", "/api/queue")).json.stats;
  repos.audit.add(visitId, "ai_fill", { stage: "plan", items: 4 });
  repos.audit.add(visitId, "edit", { field: "dose", aiFilled: true });
  repos.audit.add(visitId, "edit", { field: "dose", aiFilled: "true" }); // not the boolean: not counted
  repos.audit.add(visitId, "edit", { field: "dose", aiFilled: 1 }); // not counted either
  repos.audit.add(visitId, "edit", { field: "dose" });
  repos.audit.add(visitId, "dictation", { source: "wispr", stage: "plan" });
  repos.audit.add(visitId, "dictation", { source: "mic", stage: "plan" });
  const after = (await call("GET", "/api/queue")).json.stats;
  assert.equal(after.wisprDictations, before.wisprDictations + 1);
  // Today's seed has 12 live-AI items and no edits (see BUG-081 e): now 1 counted edit over 16 items.
  assert.equal(before.aiEditRate, 0);
  assert.equal(after.aiEditRate, 1 / 16);
  assert.equal(after.done, repos.visits.listByDate(today).filter((r) => r.visit.status === "done").length);
});

test("BUG-101: the all-days queue lists the latest visits and says how many there are", async () => {
  const { call, repos } = setup();
  const all = repos.visits.listByDate();
  assert.ok(all.length >= 3);
  const latest = repos.visits.listByDate(undefined, 2);
  assert.deepEqual(
    latest.map((r) => r.visit.id),
    all.slice(0, 2).map((r) => r.visit.id),
    "newest day first, then by token, as before",
  );
  assert.ok(latest.every((r) => r.patient.id === r.visit.patientId && typeof r.returning === "boolean"));
  const q = await call("GET", "/api/queue");
  assert.equal(q.json.total, repos.visits.count());
  assert.equal(q.json.visits.length, Math.min(repos.visits.count(), 500));
  const day = await call("GET", `/api/queue?date=${todayIst()}`);
  assert.equal(day.json.total, day.json.visits.length);
});

test("BUG-101: a visit's transcript is read through an index", () => {
  const db = openDb(":memory:");
  const plan = db
    .prepare("EXPLAIN QUERY PLAN SELECT * FROM transcript_segment WHERE visit_id = ? ORDER BY at, rowid")
    .all("x") as { detail: string }[];
  assert.ok(
    plan.some((p) => /USING INDEX segment_visit/.test(p.detail)),
    JSON.stringify(plan),
  );
});
