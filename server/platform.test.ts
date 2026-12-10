import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "./config.ts";
import { openDb } from "./db/connection.ts";
import { createRepos, nowIso } from "./db/repos.ts";
import { seedIfEmpty } from "./db/seed.ts";
import { loadPrompts } from "./ai/prompts.ts";
import { createApp } from "./app.ts";
import { Hono } from "hono";
import type { ApiError } from "./http.ts";
import { requireAccess } from "./auth/guard.ts";

/** CH-09: hospitals and doctors, sign-in, accounts and the patient's record, through the API. */
function setup(env: Record<string, string> = {}) {
  const cfg = loadConfig({ DATA_DIR: ":memory:", DEMO_MODE: "on", ...env } as NodeJS.ProcessEnv);
  const db = openDb(":memory:");
  const repos = createRepos(db);
  seedIfEmpty(repos);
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
  assert.equal((s.db.prepare("SELECT COUNT(*) AS n FROM account").get() as { n: number }).n, 1);
  assert.equal((s.db.prepare("SELECT COUNT(*) AS n FROM account_patient").get() as { n: number }).n, 1);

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
