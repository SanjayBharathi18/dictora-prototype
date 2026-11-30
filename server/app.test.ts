import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "./config.ts";
import { openDb } from "./db/connection.ts";
import { createRepos } from "./db/repos.ts";
import { seedIfEmpty } from "./db/seed.ts";
import { loadPrompts } from "./ai/prompts.ts";
import { createApp } from "./app.ts";
import { DEMO, renderTranscript } from "../shared/demo/script.ts";
import { applyPatch, type StageResponse } from "../shared/clinical/stage-patch.ts";
import type { ConsultationNote } from "../shared/schemas/note.ts";

function setup() {
  const cfg = loadConfig({
    DATA_DIR: ":memory:",
    DEMO_MODE: "on",
    USE_BUILTIN_KEYS: "off",
  } as NodeJS.ProcessEnv);
  const repos = createRepos(openDb(":memory:"));
  seedIfEmpty(repos);
  const app = createApp(
    { cfg, repos, llm: null, speech: null, prompts: loadPrompts() },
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
  return { cfg, repos, call };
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
  // Default: every day's visits, newest day first.
  assert.equal(q.json.visits.length, 7);
  assert.equal(q.json.stats.done, 4);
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

test("keys: Gemini only from the environment, speech key built in", () => {
  const none = loadConfig({} as NodeJS.ProcessEnv);
  assert.equal(none.llmMode, "rules");
  assert.equal(none.sttProvider, "cloud");
  const withKey = loadConfig({ GEMINI_API_KEY: "test-key" } as NodeJS.ProcessEnv);
  assert.equal(withKey.llmMode, "live");
  const zero = loadConfig({ USE_BUILTIN_KEYS: "off" } as NodeJS.ProcessEnv);
  assert.equal(zero.llmMode, "rules");
  assert.equal(zero.sttProvider, "browser");
});
