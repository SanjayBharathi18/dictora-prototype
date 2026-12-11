import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "./config.ts";
import { FEATURE_MIGRATIONS, openDb } from "./db/connection.ts";
import { createRepos, nowIso } from "./db/repos.ts";
import { istDay } from "../shared/time/days.ts";
import { FEATURE_SEEDS, seedFeatures, seedIfEmpty } from "./db/seed.ts";
import { createLimits } from "./guard.ts";
import { DICTIONARIES } from "../shared/i18n/t.ts";
import { similarPanel } from "./similar/panel.ts";
import { coverPanel } from "./cover/panel.ts";
import { loadPrompts } from "./ai/prompts.ts";
import { createApp } from "./app.ts";
import { Hono } from "hono";
import type { ApiError, Deps } from "./http.ts";
import { requireAccess } from "./auth/guard.ts";
import { createAccounts } from "./platform/accounts.ts";
import { createSessions } from "./auth/sessions.ts";

/** CH-09: hospitals and doctors, sign-in, accounts and the patient's record, through the API. */
function setup(env: Record<string, string> = {}) {
  const cfg = loadConfig({ DATA_DIR: ":memory:", DEMO_MODE: "on", ...env } as NodeJS.ProcessEnv);
  const db = openDb(":memory:");
  const repos = createRepos(db);
  seedIfEmpty({ cfg, db, repos });
  const app = createApp(
    { cfg, db, repos, llm: null, speech: null, prompts: loadPrompts() },
    { distDir: "__none__", ready: () => true },
  );
  /** One browser: it keeps the cookies the server sets and sends them back, like a real one. */
  const browser = () => {
    const jar = new Map<string, string>();
    const call = async (
      method: string,
      path: string,
      body?: unknown,
      headers: Record<string, string> = {},
    ) => {
      const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
      const res = await app.request(path, {
        method,
        headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const setCookies = res.headers.getSetCookie();
      for (const line of setCookies) {
        const pair = line.split(";")[0]!;
        const name = pair.slice(0, pair.indexOf("="));
        const value = pair.slice(pair.indexOf("=") + 1);
        if (!value || /max-age=0/i.test(line)) jar.delete(name);
        else jar.set(name, value);
      }
      return { status: res.status, json: (await res.json()) as any, setCookies };
    };
    return { call, jar };
  };
  return { cfg, db, repos, browser };
}

type Setup = ReturnType<typeof setup>;

const newPatient = (s: Setup, name: string) =>
  s.repos.patients.create({
    name,
    ageYears: 40,
    sex: "F",
    phone: null,
    abhaNumber: null,
    preferredLanguage: "hi-IN",
    allergies: [],
    chronic: [],
  });

/** A second hospital and doctor, as a feature's seed would add them. */
function addHospital(s: Setup) {
  const at = nowIso();
  s.db
    .prepare(
      "INSERT INTO hospital (id, name, ownership, address, department, created_at) VALUES ('h-test', 'Test Hospital', 'private', 'Test Road', 'Orthopaedics OPD', ?)",
    )
    .run(at);
  s.db
    .prepare(
      "INSERT INTO doctor (id, hospital_id, name, qualification, specialty, created_at) VALUES ('d-test', 'h-test', 'Dr Test', 'MS (Orthopaedics)', 'Orthopaedics', ?)",
    )
    .run(at);
}

test("CH-09 boot: the env clinic and doctor are h-default and d-default", () => {
  const s = setup({ CLINIC_NAME: "Test District Hospital", DOCTOR_NAME: "Dr Env" });
  const h = s.db.prepare("SELECT name, ownership, demo FROM hospital WHERE id = 'h-default'").get();
  assert.deepEqual({ ...(h as object) }, { name: "Test District Hospital", ownership: "public", demo: 1 });
  const d = s.db.prepare("SELECT name, hospital_id FROM doctor WHERE id = 'd-default'").get();
  assert.deepEqual({ ...(d as object) }, { name: "Dr Env", hospital_id: "h-default" });
});

test("CH-09 no doctor signed in: config, queue and visits behave as before", async () => {
  const s = setup();
  const { call } = s.browser();
  const cfg = await call("GET", "/api/config");
  assert.equal(cfg.json.signedInDoctor, null);
  assert.equal(cfg.json.clinic.name, s.cfg.CLINIC_NAME);
  assert.equal(cfg.json.doctor.name, s.cfg.DOCTOR_NAME);

  const q = await call("GET", "/api/queue");
  assert.equal(q.json.total, s.repos.visits.count(), "every visit is at the default hospital");
  assert.equal(q.json.visits.length, s.repos.visits.listByDate().length);
  assert.ok(q.json.visits.every((r: any) => r.visit.hospitalId === "h-default"));

  const p = newPatient(s, "Asha Devi");
  const v = await call("POST", "/api/visits", { patientId: p.id, tokenNo: 31 });
  assert.equal(v.status, 201);
  assert.equal(v.json.tokenNo, 31);
  assert.equal(v.json.hospitalId, "h-default");
  assert.equal(v.json.doctorId, "d-default");
  assert.equal(v.json.hidden, false);
  // The same patient and token again is the same visit; another patient on it is a conflict.
  assert.equal((await call("POST", "/api/visits", { patientId: p.id, tokenNo: 31 })).json.id, v.json.id);
  const other = newPatient(s, "Bina Rani");
  assert.equal((await call("POST", "/api/visits", { patientId: other.id, tokenNo: 31 })).status, 409);
});

test("CH-09 demo doctor sign-in scopes config, queue, boards and new visits to the hospital", async () => {
  const s = setup();
  addHospital(s);
  const doc = s.browser();
  const list = await doc.call("GET", "/api/doctors");
  assert.equal(list.status, 200);
  assert.equal(list.json.doctors[0].id, "d-default", "the default doctor comes first");
  assert.ok(list.json.doctors.some((x: any) => x.id === "d-test" && x.hospitalName === "Test Hospital"));

  const signIn = await doc.call("POST", "/api/auth/doctor", { doctorId: "d-test" });
  assert.equal(signIn.status, 200);
  assert.equal(signIn.json.hospital.id, "h-test");
  const cookie = signIn.setCookies.find((x) => x.startsWith("dx_doc="))!;
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Path=\/api/);
  assert.doesNotMatch(cookie, /Secure/, "not Secure on plain-http localhost");
  const token = cookie.split(";")[0]!.slice("dx_doc=".length);
  const stored = s.db.prepare("SELECT id FROM session WHERE kind = 'doctor'").all() as { id: string }[];
  assert.equal(stored.length, 1);
  assert.notEqual(stored[0]!.id, token, "the database keeps only a hash of the session token");

  const cfg = await doc.call("GET", "/api/config");
  assert.deepEqual(cfg.json.signedInDoctor, {
    id: "d-test",
    name: "Dr Test",
    hospitalId: "h-test",
    hospitalName: "Test Hospital",
  });
  assert.equal(cfg.json.clinic.name, "Test Hospital");
  assert.equal(cfg.json.clinic.department, "Orthopaedics OPD");
  assert.equal(cfg.json.doctor.name, "Dr Test");

  // Her visits at the default hospital are not on this hospital's queue or in its lookup (C18).
  const empty = await doc.call("GET", "/api/queue");
  assert.equal(empty.json.visits.length, 0);
  assert.equal(empty.json.total, 0);
  assert.equal(empty.json.nextToken, 501);
  const look = await doc.call("POST", "/api/patients/lookup", { phone: "9845012345" });
  assert.equal(look.json.matches.length, 1, "the patient is found");
  assert.equal(look.json.matches[0].lastVisit, null, "but not another hospital's notes");

  // A new visit with no token takes this hospital's next one, and carries the doctor.
  const ramesh = look.json.matches[0].patient.id as string;
  const v = await doc.call("POST", "/api/visits", { patientId: ramesh });
  assert.equal(v.status, 201);
  assert.deepEqual([v.json.tokenNo, v.json.hospitalId, v.json.doctorId], [501, "h-test", "d-test"]);
  const q = await doc.call("GET", "/api/queue");
  assert.deepEqual(
    q.json.visits.map((r: any) => r.visit.id),
    [v.json.id],
  );
  assert.equal(q.json.visits[0].returning, false, "returning means an earlier visit at this hospital");
  assert.equal(q.json.nextToken, 502);
  const detail = await doc.call("GET", `/api/visits/${v.json.id}`);
  assert.equal(detail.json.lastVisit, null);

  // Another browser with no doctor still sees the default hospital, without the new visit.
  const nobody = s.browser();
  const def = await nobody.call("GET", "/api/queue");
  assert.ok(def.json.visits.length > 0);
  assert.ok(def.json.visits.every((r: any) => r.visit.hospitalId === "h-default"));
  assert.equal((await nobody.call("GET", `/api/pharmacy`)).json.rows.length > 0, true);
  assert.equal((await doc.call("GET", `/api/pharmacy`)).json.rows.length, 0);
  assert.equal((await doc.call("GET", `/api/nursing`)).json.tasks.length, 0);

  // Signing out ends the session; the queue is the default hospital's again.
  const out = await doc.call("POST", "/api/auth/doctor/logout", {});
  assert.equal(out.status, 200);
  assert.equal(doc.jar.has("dx_doc"), false);
  assert.equal((s.db.prepare("SELECT COUNT(*) AS n FROM session").get() as { n: number }).n, 0);
  assert.equal((await doc.call("GET", "/api/config")).json.signedInDoctor, null);
});

test("CH-09 demo doctor sign-in: unknown doctor 404, stale cookie ignored, Secure when hosted", async () => {
  const s = setup({ PUBLIC_URL: "https://dictora.example" });
  const doc = s.browser();
  assert.equal((await doc.call("POST", "/api/auth/doctor", { doctorId: "d-nobody" })).status, 404);
  assert.equal((await doc.call("POST", "/api/auth/doctor", {})).status, 400);
  const ok = await doc.call("POST", "/api/auth/doctor", { doctorId: "d-default" });
  assert.match(
    ok.setCookies.find((x) => x.startsWith("dx_doc="))!,
    /Secure/,
  );
  // A cookie the server doesn't know is no session.
  const stale = await s
    .browser()
    .call("GET", "/api/config", undefined, { cookie: "dx_doc=not-a-real-session-token" });
  assert.equal(stale.json.signedInDoctor, null);
});

test("CH-09 demo doctor sign-in is off without demo mode", async () => {
  const s = setup({ DEMO_MODE: "off" });
  const { call } = s.browser();
  assert.equal((await call("GET", "/api/doctors")).status, 404);
  assert.equal((await call("POST", "/api/auth/doctor", { doctorId: "d-default" })).status, 404);
  assert.equal((await call("GET", "/api/config")).json.signedInDoctor, null);
});

/** Phone sign-in, as the app does it: ask for a code, then send the demo code back. */
async function signIn(b: ReturnType<Setup["browser"]>, phone: string) {
  const otp = await b.call("POST", "/api/auth/otp", { phone });
  assert.equal(otp.status, 200, JSON.stringify(otp.json));
  const v = await b.call("POST", "/api/auth/verify", { phone, code: otp.json.demoCode });
  assert.equal(v.status, 200, JSON.stringify(v.json));
  return v;
}

test("CH-09 phone sign-in: code, verify, me; her own patients are linked by phone", async () => {
  const s = setup();
  const b = s.browser();
  const otp = await b.call("POST", "/api/auth/otp", { phone: "+91 98450 12345" });
  assert.equal(otp.status, 200);
  assert.equal(otp.json.ok, true);
  assert.equal(otp.json.expiresInSec, 300);
  assert.match(otp.json.demoCode, /^\d{6}$/);
  const row = s.db.prepare("SELECT * FROM otp").get() as Record<string, unknown>;
  assert.equal(row["phone"], "9845012345", "kept as its 10 digits");
  assert.ok(!JSON.stringify(row).includes(`"${otp.json.demoCode}"`), "the code itself is not stored");

  const v = await b.call("POST", "/api/auth/verify", { phone: "98450 12345", code: otp.json.demoCode });
  assert.equal(v.status, 200);
  assert.equal(v.json.account.phoneMasked, "98xxxxxx45");
  assert.equal(v.json.account.uiLanguage, null);
  assert.deepEqual(
    v.json.profiles.map((p: any) => [p.name, p.role]),
    [["Ramesh Kumar", "self"]],
  );
  const cookie = v.setCookies.find((x) => x.startsWith("dx_pat="))!;
  for (const flag of [/HttpOnly/, /SameSite=Lax/, /Path=\/api/, /Max-Age=2592000/])
    assert.match(cookie, flag);
  assert.doesNotMatch(cookie, /Secure/);

  const me = await b.call("GET", "/api/me");
  assert.equal(me.status, 200);
  assert.deepEqual(me.json, v.json);
  // Signing in again keeps one account and one link.
  await signIn(b, "9845012345");
  const count = (sql: string) => (s.db.prepare(sql).get("9845012345") as { n: number }).n;
  assert.equal(count("SELECT COUNT(*) AS n FROM account WHERE phone = ?"), 1);
  assert.equal(
    count(
      "SELECT COUNT(*) AS n FROM account_patient ap JOIN account a ON a.id = ap.account_id WHERE a.phone = ?",
    ),
    1,
  );

  assert.equal((await b.call("POST", "/api/auth/logout", {})).status, 200);
  assert.equal(b.jar.has("dx_pat"), false);
  const out = await b.call("GET", "/api/me");
  assert.equal(out.status, 401);
  assert.equal(out.json.error.code, "auth_required");
  // An old token no longer works either.
  const stale = await s.browser().call("GET", "/api/me", undefined, {
    cookie: cookie.split(";")[0]!,
  });
  assert.equal(stale.status, 401);
});

test("CH-09 phone sign-in: wrong codes count down, a code is used once, and expires", async () => {
  const s = setup();
  const b = s.browser();
  const { json } = await b.call("POST", "/api/auth/otp", { phone: "9123456789" });
  const wrong = json.demoCode === "000000" ? "111111" : "000000";
  for (const left of [4, 3, 2, 1]) {
    const r = await b.call("POST", "/api/auth/verify", { phone: "9123456789", code: wrong });
    assert.equal(r.status, 400);
    assert.equal(r.json.error.code, "otp_invalid");
    assert.equal(r.json.error.attemptsLeft, left);
  }
  const last = await b.call("POST", "/api/auth/verify", { phone: "9123456789", code: "12" });
  assert.equal(last.json.error.attemptsLeft, 0, "a malformed code is a wrong try too");
  const gone = await b.call("POST", "/api/auth/verify", { phone: "9123456789", code: json.demoCode });
  assert.equal(gone.json.error.code, "otp_expired", "no tries left: even the right code is refused");

  const again = await b.call("POST", "/api/auth/otp", { phone: "9123456789" });
  const ok = await b.call("POST", "/api/auth/verify", { phone: "9123456789", code: again.json.demoCode });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.json.profiles, [], "a new number has no profile yet");
  const reuse = await b.call("POST", "/api/auth/verify", { phone: "9123456789", code: again.json.demoCode });
  assert.equal(reuse.json.error.code, "otp_expired", "a code works once");

  const late = await b.call("POST", "/api/auth/otp", { phone: "9123456789" });
  s.db.prepare("UPDATE otp SET expires_at = '2000-01-01T00:00:00.000Z'").run();
  const expired = await b.call("POST", "/api/auth/verify", { phone: "9123456789", code: late.json.demoCode });
  assert.equal(expired.status, 400);
  assert.equal(expired.json.error.code, "otp_expired");
  assert.ok(expired.json.error.hint);
});

test("CH-09 phone sign-in: rate limit per phone, bad numbers, and no SMS without demo mode", async () => {
  const s = setup();
  const b = s.browser();
  for (let i = 0; i < 3; i++)
    assert.equal((await b.call("POST", "/api/auth/otp", { phone: "9000000099" })).status, 200);
  const fourth = await b.call("POST", "/api/auth/otp", { phone: "9000000099" });
  assert.equal(fourth.status, 429);
  assert.equal(fourth.json.error.code, "rate_limited");
  assert.equal((await b.call("POST", "/api/auth/otp", { phone: "9000000098" })).status, 200, "per phone");
  const bad = await b.call("POST", "/api/auth/otp", { phone: "12345" });
  assert.equal(bad.status, 400);
  assert.equal(bad.json.error.code, "invalid_body");

  const off = setup({ DEMO_MODE: "off" }).browser();
  const r = await off.call("POST", "/api/auth/otp", { phone: "9845012345" });
  assert.equal(r.status, 503);
  assert.equal(r.json.error.code, "sms_unavailable");
  assert.equal(r.json.demoCode, undefined);
});

test("CH-09 phone sign-in: logs carry a masked phone and never the code", async () => {
  const s = setup();
  const b = s.browser();
  const lines: string[] = [];
  const keep = { log: console.log, error: console.error };
  console.log = (...a: unknown[]) => void lines.push(a.join(" "));
  console.error = console.log;
  try {
    const v = await signIn(b, "9845012345");
    assert.equal(v.status, 200);
    const otp = await b.call("POST", "/api/auth/otp", { phone: "9845012345" });
    await b.call("POST", "/api/auth/verify", { phone: "9845012345", code: "999999" });
    const text = lines.join("\n");
    assert.ok(lines.length > 0);
    assert.ok(!text.includes("9845012345"), "no full phone number in the logs");
    assert.ok(!text.includes(otp.json.demoCode), "no code in the logs");
    assert.ok(text.includes("98xxxxxx45"));
  } finally {
    Object.assign(console, keep);
  }
});

test("CH-09 an account with no profile creates one, linked as self", async () => {
  const s = setup();
  const b = s.browser();
  const none = await b.call("POST", "/api/me/patients", {
    name: "Lakshmi",
    ageYears: 60,
    sex: "F",
    preferredLanguage: "kn-IN",
  });
  assert.equal(none.status, 401);
  await signIn(b, "9123456780");
  const p = await b.call("POST", "/api/me/patients", {
    name: "Lakshmi Devi",
    ageYears: 60,
    sex: "F",
    preferredLanguage: "kn-IN",
  });
  assert.equal(p.status, 201);
  assert.equal(p.json.firstName, "Lakshmi");
  assert.equal(p.json.language, "kn-IN");
  assert.equal(p.json.role, "self");
  assert.equal(s.repos.patients.get(p.json.patientId)!.phone, "9123456780");
  assert.equal((await b.call("GET", "/api/me")).json.profiles.length, 1);
  const bad = await b.call("POST", "/api/me/patients", { name: "", ageYears: 60, sex: "F" });
  assert.equal(bad.status, 400);
});

test("CH-09 requireAccess: 401 when nobody is signed in, then 403 without a live link", async () => {
  const s = setup();
  const deps = { cfg: s.cfg, db: s.db, repos: s.repos, llm: null, speech: null, prompts: loadPrompts() };
  const probe = new Hono();
  probe.onError((e, c) => c.json({ code: (e as ApiError).code }, (e as ApiError).status));
  probe.get("/probe/:pid", (c) => c.json(requireAccess(c, deps, c.req.param("pid"))));
  const me = s.browser();
  const v = await signIn(me, "9845012345");
  const ramesh = v.json.profiles[0].patientId as string;
  const cookie = [...me.jar].map(([k, val]) => `${k}=${val}`).join("; ");
  const get = async (path: string, headers: Record<string, string> = {}) => {
    const res = await probe.request(path, { headers });
    return { status: res.status, json: (await res.json()) as any };
  };
  assert.deepEqual((await get(`/probe/${ramesh}`)).json, { code: "auth_required" });
  assert.equal((await get(`/probe/${ramesh}`)).status, 401);
  const ok = await get(`/probe/${ramesh}`, { cookie });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.json, { accountId: v.json.account.id, role: "self" });
  const priya = s.repos.patients.lookup({ phone: "9000000011", abha: null, name: null, age: null })[0]!;
  const stranger = await get(`/probe/${priya.id}`, { cookie });
  assert.equal(stranger.status, 403);
  assert.equal(stranger.json.code, "forbidden");
  // A removed link gives no access.
  s.db.prepare("UPDATE account_patient SET removed_at = ?").run(nowIso());
  assert.equal((await get(`/probe/${ramesh}`, { cookie })).status, 403);
});

const RAMESH_PHONE = "9845012345";
const SURESH_PHONE = "9000000013";
const yes = { given: true, method: "voice", transcript: "haan", language: "hi-IN" };

test("CH-09 record: her confirmed visits with labels, the visit view and its instructions", async () => {
  const s = setup();
  const b = s.browser();
  const pid = (await signIn(b, RAMESH_PHONE)).json.profiles[0].patientId as string;
  const rec = await b.call("GET", `/api/me/patients/${pid}/record`);
  assert.equal(rec.status, 200);
  assert.equal(rec.json.profile.patientId, pid);
  assert.equal(rec.json.entries.length, 1, "his one confirmed visit; nothing unconfirmed");
  const e = rec.json.entries[0];
  assert.equal(e.type, "visit");
  assert.equal(e.hospital, s.cfg.CLINIC_NAME);
  assert.equal(e.doctor, s.cfg.DOCTOR_NAME);
  assert.equal(e.label.key, "doctor_confirmed");
  // In his language (Hindi) by default; any of the 7 on request.
  assert.ok(e.label.text.startsWith(`डॉक्टर द्वारा पुष्ट · ${s.cfg.DOCTOR_NAME} · `), e.label.text);
  const en = (await b.call("GET", `/api/me/patients/${pid}/record?lang=en-IN`)).json.entries[0];
  assert.match(
    en.label.text,
    new RegExp(`^Doctor-confirmed · ${s.cfg.DOCTOR_NAME} · \\d{1,2} [A-Z][a-z]{2} \\d{4}$`),
  );
  assert.equal(e.rxCount, 2);
  assert.match(e.summary, /PARACETAMOL/);
  assert.equal(e.hidden, false);
  assert.equal(e.demo, true);

  const v = await b.call("GET", `/api/me/patients/${pid}/visits/${e.id}`);
  assert.equal(v.status, 200);
  assert.equal(v.json.date, e.date);
  assert.equal(v.json.plan.rx.length, 2);
  assert.equal(v.json.doctor.name, s.cfg.DOCTOR_NAME);
  assert.equal(v.json.hospital.id, "h-default");
  assert.equal(v.json.transcriptLabel.key, "transcript");
  assert.ok(Array.isArray(v.json.transcript));

  const ins = await b.call("GET", `/api/me/patients/${pid}/visits/${e.id}/instructions?lang=hi-IN`);
  assert.equal(ins.status, 200);
  assert.equal(ins.json.mode, "template", "zero keys: the fixed phrases, said so");
  assert.ok(ins.json.text.length > 20);
  const again = await b.call("GET", `/api/me/patients/${pid}/visits/${e.id}/instructions?lang=hi-IN`);
  assert.deepEqual(again.json, { text: ins.json.text, mode: "cached" });
  assert.equal((await b.call("GET", `/api/me/patients/${pid}/record?lang=xx`)).status, 400);
  assert.equal((await b.call("GET", `/api/me/patients/${pid}/visits/nope`)).status, 404);

  // A visit the doctor has not confirmed is not in her record, nor can it be opened.
  const suresh = s.browser();
  const spid = (await signIn(suresh, SURESH_PHONE)).json.profiles[0].patientId as string;
  assert.equal((await suresh.call("GET", `/api/me/patients/${spid}/record`)).json.entries.length, 0);
  const waiting = s.repos.visits.listByDate().find((r) => r.patient.id === spid)!.visit;
  assert.equal((await suresh.call("GET", `/api/me/patients/${spid}/visits/${waiting.id}`)).status, 404);
  assert.equal(
    (await suresh.call("GET", `/api/me/patients/${spid}/visits/${waiting.id}/instructions`)).status,
    404,
  );
  // Nor is another patient's visit, under her own profile.
  assert.equal((await suresh.call("GET", `/api/me/patients/${spid}/visits/${e.id}`)).status, 404);
});

test("CH-09 access: nobody signed in is 401; a stranger is 403 on every profile route", async () => {
  const s = setup();
  const pid = (await signIn(s.browser(), RAMESH_PHONE)).json.profiles[0].patientId as string;
  const anon = s.browser();
  const stranger = s.browser();
  await signIn(stranger, "9123400009");
  const routes: [string, string, unknown?][] = [
    ["GET", `/api/me/patients/${pid}/record`],
    ["GET", `/api/me/patients/${pid}/visits/x`],
    ["GET", `/api/me/patients/${pid}/visits/x/instructions`],
    ["PATCH", `/api/me/patients/${pid}`, { preferredLanguage: "ta-IN" }],
    ["PATCH", `/api/me/patients/${pid}/visits/x`, { hidden: true }],
    ["PATCH", `/api/me/patients/${pid}/items/x`, { hidden: true }],
    ["GET", `/api/me/patients/${pid}/family`],
    ["POST", `/api/me/patients/${pid}/family`, { phone: "9123400010", relation: "son", consent: yes }],
    ["POST", `/api/me/patients/${pid}/family/x/remove`, {}],
  ];
  for (const [method, path, payload] of routes) {
    const a = await anon.call(method, path, payload);
    assert.equal(a.status, 401, `${method} ${path}`);
    assert.equal(a.json.error.code, "auth_required");
    const f = await stranger.call(method, path, payload);
    assert.equal(f.status, 403, `${method} ${path}`);
    assert.equal(f.json.error.code, "forbidden");
  }
});

test("CH-09 family: invite after a yes, the member sees her profile, removal ends it at once", async () => {
  const s = setup();
  const ramesh = s.browser();
  const pid = (await signIn(ramesh, RAMESH_PHONE)).json.profiles[0].patientId as string;
  const invite = (body: unknown) => ramesh.call("POST", `/api/me/patients/${pid}/family`, body);

  const noYes = await invite({ phone: "9123400001", relation: "son", consent: { ...yes, given: false } });
  assert.equal(noYes.status, 400);
  assert.equal(noYes.json.error.code, "consent_required");
  assert.equal((await invite({ phone: "123", relation: "son", consent: yes })).status, 400);
  assert.equal((await invite({ phone: RAMESH_PHONE, relation: "self", consent: yes })).status, 400);
  assert.equal((await invite({ phone: "+91 91234 00001", relation: "son", consent: yes })).status, 200);
  const row = s.db
    .prepare(
      "SELECT role, relation, consent_json FROM account_patient WHERE role = 'family' AND patient_id = ?",
    )
    .get(pid) as {
    relation: string;
    consent_json: string;
  };
  assert.equal(row.relation, "son");
  assert.deepEqual(
    { ...JSON.parse(row.consent_json), at: "" },
    { ...yes, at: "", by: (await ramesh.call("GET", "/api/me")).json.account.id },
  );
  const fam = await ramesh.call("GET", `/api/me/patients/${pid}/family`);
  assert.equal(fam.json.members.length, 1);
  assert.equal(fam.json.members[0].phoneMasked, "91xxxxxx01");
  assert.equal(fam.json.members[0].relation, "son");

  const son = s.browser();
  const sonMe = await signIn(son, "9123400001");
  assert.deepEqual(
    sonMe.json.profiles.map((p: any) => [p.patientId, p.role, p.relation]),
    [[pid, "family", "son"]],
  );
  assert.equal((await son.call("GET", `/api/me/patients/${pid}/record`)).status, 200);
  assert.equal((await son.call("GET", `/api/me/patients/${pid}/family`)).status, 200);
  // Family never changes sharing (C18): no hiding, no adding or removing family.
  const entry = (await son.call("GET", `/api/me/patients/${pid}/record`)).json.entries[0];
  assert.equal(
    (await son.call("PATCH", `/api/me/patients/${pid}/visits/${entry.id}`, { hidden: true })).status,
    403,
  );
  assert.equal(
    (
      await son.call("POST", `/api/me/patients/${pid}/family`, {
        phone: "9123400002",
        relation: "x",
        consent: yes,
      })
    ).status,
    403,
  );
  // Family may set her language for her.
  const lang = await son.call("PATCH", `/api/me/patients/${pid}`, { preferredLanguage: "ta-IN" });
  assert.equal(lang.json.language, "ta-IN");

  const member = fam.json.members[0].accountId as string;
  assert.equal(
    (await son.call("POST", `/api/me/patients/${pid}/family/${member}/remove`, {})).status,
    403,
    "only she removes",
  );
  assert.equal(
    (await ramesh.call("POST", `/api/me/patients/${pid}/family/${member}/remove`, {})).status,
    200,
  );
  assert.equal((await son.call("GET", `/api/me/patients/${pid}/record`)).status, 403, "at once");
  assert.deepEqual((await son.call("GET", "/api/me")).json.profiles, []);
  assert.equal((await ramesh.call("GET", `/api/me/patients/${pid}/family`)).json.members.length, 0);
  assert.equal(
    (await ramesh.call("POST", `/api/me/patients/${pid}/family/${member}/remove`, {})).status,
    404,
  );
  const audit = s.db.prepare("SELECT type FROM audit_event WHERE type LIKE 'family_%' ORDER BY at").all();
  assert.deepEqual(
    audit.map((a: any) => a.type),
    ["family_added", "family_removed"],
  );
  assert.ok(!JSON.stringify(s.db.prepare("SELECT * FROM audit_event").all()).includes("9123400001"));

  // Invited again: access is back.
  assert.equal((await invite({ phone: "9123400001", relation: "son", consent: yes })).status, 200);
  assert.equal((await son.call("GET", `/api/me/patients/${pid}/record`)).status, 200);
});

test("CH-09 hiding: she hides a visit; it stays in her timeline, marked", async () => {
  const s = setup();
  const b = s.browser();
  const pid = (await signIn(b, RAMESH_PHONE)).json.profiles[0].patientId as string;
  const entry = (await b.call("GET", `/api/me/patients/${pid}/record`)).json.entries[0];
  assert.deepEqual(
    (await b.call("PATCH", `/api/me/patients/${pid}/visits/${entry.id}`, { hidden: true })).json,
    {
      ok: true,
    },
  );
  const after = (await b.call("GET", `/api/me/patients/${pid}/record`)).json.entries;
  assert.equal(after.length, 1);
  assert.equal(after[0].hidden, true);
  assert.equal(s.repos.visits.get(entry.id)!.hidden, true);
  assert.equal((await b.call("GET", `/api/me/patients/${pid}/visits/${entry.id}`)).json.hidden, true);
  await b.call("PATCH", `/api/me/patients/${pid}/visits/${entry.id}`, { hidden: false });
  assert.equal(s.repos.visits.get(entry.id)!.hidden, false);
  assert.equal((await b.call("PATCH", `/api/me/patients/${pid}/items/nope`, { hidden: true })).status, 404);
  assert.equal(
    (await b.call("PATCH", `/api/me/patients/${pid}/visits/${entry.id}`, { hidden: "yes" })).status,
    400,
  );

  // A record item (CH-11 adds them) is in the timeline with its label, and can be hidden too.
  s.db
    .prepare(
      "INSERT INTO record_item (id, patient_id, kind, title, item_date, source, author, text, demo, created_at) VALUES ('ri-1', ?, 'abha', 'Discharge summary', '2026-01-05', 'Some Hospital', NULL, 'Admitted for fever.', 1, ?)",
    )
    .run(pid, nowIso());
  const withItem = (await b.call("GET", `/api/me/patients/${pid}/record?lang=en-IN`)).json.entries;
  const item = withItem.find((x: any) => x.id === "ri-1");
  assert.equal(item.label.text, "ABHA record (demo) · Some Hospital · 5 Jan 2026");
  assert.equal(item.kind, "abha");
  assert.equal((await b.call("PATCH", `/api/me/patients/${pid}/items/ri-1`, { hidden: true })).status, 200);
  assert.equal(
    (await b.call("GET", `/api/me/patients/${pid}/record`)).json.entries.find((x: any) => x.id === "ri-1")
      .hidden,
    true,
  );
});

test("CH-09 the account's own language may differ from hers", async () => {
  const s = setup();
  const b = s.browser();
  await signIn(b, RAMESH_PHONE);
  const me = await b.call("PATCH", "/api/me", { uiLanguage: "en-IN" });
  assert.equal(me.json.account.uiLanguage, "en-IN");
  assert.equal(me.json.profiles[0].language, "hi-IN");
  assert.equal((await b.call("PATCH", "/api/me", { uiLanguage: null })).json.account.uiLanguage, null);
  assert.equal((await b.call("PATCH", "/api/me", { uiLanguage: "fr-FR" })).status, 400);
});

const IRFAN_PHONE = "9000000012";

test("CH-09 today: doses from her confirmed prescriptions at the demo clock's time, and check-ins", async () => {
  const s = setup();
  const b = s.browser();
  const me = await signIn(b, IRFAN_PHONE);
  const pid = me.json.profiles[0].patientId as string;
  const day = istDay();
  const at = `${day}T20:10:00+05:30`;
  const t = await b.call("GET", `/api/me/patients/${pid}/today?now=${encodeURIComponent(at)}`);
  assert.equal(t.status, 200);
  assert.equal(t.json.now, new Date(at).toISOString());
  assert.equal(t.json.demoClock, true);
  // Today's visit renews his metformin (BD) and telmisartan (OD): the newer rows, once each.
  const doses = t.json.doses as any[];
  assert.deepEqual(
    doses.map((x) => [x.medicine.toLowerCase(), x.dueAt.slice(11, 16), x.status]),
    [
      ["metformin", "08:00", "missed"],
      ["telmisartan", "08:00", "missed"],
      ["metformin", "20:00", "due"],
    ],
  );
  const todays = s.repos.visits.confirmedFor(pid)[0]!;
  assert.ok(doses.every((x) => x.visitId === todays.id));
  assert.deepEqual(t.json.followUps, [], "his follow-ups are weeks away");

  const night = doses[2];
  const ci = await b.call("POST", `/api/me/patients/${pid}/checkins`, {
    visitId: night.visitId,
    rxItemId: night.rxItemId,
    dueAt: night.dueAt,
    answer: "taken",
    method: "voice",
  });
  assert.equal(ci.status, 201);
  assert.equal(ci.json.ok, true);
  const row = s.db.prepare("SELECT * FROM checkin WHERE id = ?").get(ci.json.id) as Record<string, unknown>;
  assert.equal(row["by_account"], me.json.account.id);
  assert.equal(String(row["medicine"]).toLowerCase(), "metformin");
  assert.equal(row["due_at"], new Date(night.dueAt).toISOString());
  assert.equal(row["method"], "voice");
  const after = await b.call("GET", `/api/me/patients/${pid}/today?now=${encodeURIComponent(at)}`);
  assert.deepEqual(
    after.json.doses.map((x: any) => x.status),
    ["missed", "missed", "taken"],
  );
  // At 07:30 the morning doses are due; tonight's is still to come.
  const early = await b.call(
    "GET",
    `/api/me/patients/${pid}/today?now=${encodeURIComponent(`${day}T07:30:00+05:30`)}`,
  );
  assert.deepEqual(
    early.json.doses.map((x: any) => x.status),
    ["due", "due", "taken"],
  );

  const post = (over: Record<string, unknown>) =>
    b.call("POST", `/api/me/patients/${pid}/checkins`, {
      visitId: night.visitId,
      rxItemId: night.rxItemId,
      dueAt: night.dueAt,
      answer: "taken",
      method: "tap",
      ...over,
    });
  assert.equal((await post({ rxItemId: "nope" })).status, 404);
  assert.equal((await post({ visitId: "nope" })).status, 404);
  assert.equal((await post({ answer: "maybe" })).status, 400);
  assert.equal((await post({ dueAt: "tonight" })).status, 400);
  assert.equal((await b.call("GET", `/api/me/patients/${pid}/today?now=soon`)).status, 400);
});

test("CH-09 today: without demo mode the clock can't be moved", async () => {
  const s = setup({ DEMO_MODE: "off" });
  const account = createAccounts(s.db).signIn(IRFAN_PHONE);
  const token = createSessions(s.db).start("patient", { accountId: account.id });
  const pid = createAccounts(s.db).profiles(account.id)[0]!.patientId;
  const b = s.browser();
  b.jar.set("dx_pat", token);
  const t = await b.call("GET", `/api/me/patients/${pid}/today?now=2000-01-01T00:00:00Z`);
  assert.equal(t.status, 200);
  assert.equal(t.json.demoClock, false);
  assert.ok(Math.abs(Date.parse(t.json.now) - Date.now()) < 60_000, "the real clock");
  assert.equal((await b.call("GET", `/api/me/patients/${pid}/today?now=soon`)).status, 200, "ignored");
});

test("CH-09 scaffold: each feature's router, seed, migrations, strings and panels are wired once", async () => {
  const s = setup();
  const d: Deps = { cfg: s.cfg, db: s.db, repos: s.repos, llm: null, speech: null, prompts: loadPrompts() };
  // Routers: one per feature, each a Hono router (mounted under /api by createApp).
  const limits = createLimits(s.cfg);
  for (const [file, name] of [
    ["p4-share", "p4ShareRoutes"],
    ["p4-sources", "p4SourcesRoutes"],
    ["p2-assistant", "p2AssistantRoutes"],
    ["p3-cover", "p3CoverRoutes"],
    ["p1-nearby", "p1NearbyRoutes"],
    ["p5-similar", "p5SimilarRoutes"],
  ] as const) {
    const m = (await import(`./routes/${file}.ts`)) as Record<string, unknown>;
    const make = m[name] as (d: Deps, l: typeof limits) => unknown;
    assert.equal(typeof make, "function", name);
    assert.ok(make(d, limits) instanceof Hono, name);
  }
  // Seeds: in order, and each runs again without harm (it deletes its own rows first).
  assert.deepEqual(
    FEATURE_SEEDS.map((f) => f.feature),
    ["p4share", "p4sources", "p2", "p3", "p1", "p5", "journey"],
  );
  seedFeatures(s.db);
  seedFeatures(s.db);
  // Migrations: one list per feature, each run to its end (schema_migration counts them).
  assert.deepEqual(
    FEATURE_MIGRATIONS.map((f) => f.feature),
    ["p4share", "p4sources", "p2", "p3", "p1", "p5"],
  );
  const ran = s.db.prepare("SELECT version FROM schema_migration WHERE feature = ?");
  for (const f of FEATURE_MIGRATIONS)
    assert.equal((ran.get(f.feature) as { version: number } | undefined)?.version ?? 0, f.migrations.length);
  // Strings: one dictionary per feature.
  assert.deepEqual(
    DICTIONARIES.map((x) => x.feature),
    ["core", "p4share", "p4sources", "p2", "p3", "p1", "p5", "journey"],
  );
  // Panels (CH-15, CH-13): the server side exists for CH-10 to call.
  assert.equal(typeof similarPanel, "function");
  assert.equal(typeof coverPanel, "function");
});
