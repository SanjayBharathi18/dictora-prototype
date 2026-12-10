import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "./config.ts";
import { openDb } from "./db/connection.ts";
import { createRepos, nowIso } from "./db/repos.ts";
import { seedIfEmpty } from "./db/seed.ts";
import { loadPrompts } from "./ai/prompts.ts";
import { createApp } from "./app.ts";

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
