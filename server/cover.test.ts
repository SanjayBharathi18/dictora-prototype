import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "./config.ts";
import { openDb } from "./db/connection.ts";
import { createRepos, nowIso } from "./db/repos.ts";
import { resetDemo, seedFeatures, seedIfEmpty } from "./db/seed.ts";
import { loadPrompts } from "./ai/prompts.ts";
import { createApp } from "./app.ts";
import { LlmUnusable, type LlmCall } from "./ai/llm.ts";
import { platformPrompt } from "./ai/platform-prompts.ts";
import type { ApiError } from "./http.ts";
import { parseCoverLlm, readCard } from "./cover/read-card.ts";
import { createCover } from "./cover/pmjay.ts";
import { coverPanel } from "./cover/panel.ts";
import { packages, shippedPackages } from "./cover/packages.ts";
import { BANYAN_PMJAY, CITY_DISTRICT_PMJAY } from "./db/seed-p3.ts";
import { HospitalPmjay, type CoverResult } from "../shared/schemas/cover.ts";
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

// ---- T4: the LLM steps (fake LLM; zero keys)

const PHOTO = { mime: "image/jpeg" as const, base64: "A".repeat(200) };

/** A fake LLM that answers one stage and records what it was asked (never a real call). */
function fakeLlm(
  answers: Record<string, unknown>,
  calls: { label: string; images: number; user: string }[] = [],
) {
  const llm: LlmCall = async (args) => {
    calls.push({ label: args.label, images: args.images?.length ?? 0, user: args.user });
    if (!(args.label in answers)) throw new LlmUnusable("no model answered: test");
    return args.schema.parse(answers[args.label]);
  };
  return { llm, calls };
}

test("CH-13.T4 read_card: zero keys is 503; a fake LLM's number is cut to its last 4", async () => {
  const s = setup();
  await assert.rejects(
    readCard(s.deps, PHOTO, AbortSignal.timeout(1000)),
    (e: ApiError) => e.status === 503 && e.code === "llm_unavailable",
  );
  const { llm, calls } = fakeLlm({
    read_card: {
      scheme: "vay_vandana",
      nameOnCard: " Meenakshi Sundaram ",
      cardNumber: "PMJAY 1234 5678 4821",
    },
  });
  const r = await readCard({ ...s.deps, llm }, PHOTO, AbortSignal.timeout(1000));
  assert.deepEqual(r, {
    scheme: "vay_vandana",
    nameOnCard: "Meenakshi Sundaram",
    last4: "4821",
    mode: "live",
  });
  assert.deepEqual(
    calls.map((c) => [c.label, c.images]),
    [["read_card", 1]],
  );
  assert.ok(!JSON.stringify(r).includes("5678"), "the full number never leaves");
  const unclear = fakeLlm({ read_card: { scheme: "unclear", nameOnCard: null, cardNumber: "12" } });
  assert.deepEqual(await readCard({ ...s.deps, llm: unclear.llm }, PHOTO, AbortSignal.timeout(1000)), {
    scheme: null,
    nameOnCard: null,
    last4: null,
    mode: "live",
  });
  const broken = fakeLlm({});
  await assert.rejects(
    readCard({ ...s.deps, llm: broken.llm }, PHOTO, AbortSignal.timeout(1000)),
    (e: ApiError) => e.status === 502 && e.code === "read_failed",
  );
});

test("CH-13.T4 parse_cover: null with zero keys or a failure; masked last 4 from a fake LLM", async () => {
  const s = setup();
  assert.equal(await parseCoverLlm(s.deps, "something", "ta-IN", AbortSignal.timeout(1000)), null);
  const { llm, calls } = fakeLlm({ parse_cover: { scheme: "abark", last4: "AB-12-34" } });
  assert.deepEqual(await parseCoverLlm({ ...s.deps, llm }, "en card", "kn-IN", AbortSignal.timeout(1000)), {
    scheme: "abark",
    last4: "1234",
  });
  assert.deepEqual(JSON.parse(calls[0]!.user), { language: "kn-IN", words: "en card" });
  const broken = fakeLlm({});
  assert.equal(
    await parseCoverLlm({ ...s.deps, llm: broken.llm }, "x", "en-IN", AbortSignal.timeout(1000)),
    null,
  );
  // Both prompts load, after the shared platform rules.
  for (const name of ["read-card", "parse-cover"])
    assert.match(platformPrompt(name), /^You work inside Dictora/);
});

// ---- T5: the routes, as the app calls them, and the doctor panel

/** One browser: it keeps the cookies the server sets and sends them back. */
function browser(app: ReturnType<typeof setup>["app"]) {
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
    return { status: res.status, json: (await res.json()) as any };
  };
  return { call };
}

async function signIn(b: ReturnType<typeof browser>, phone: string) {
  const otp = await b.call("POST", "/api/auth/otp", { phone });
  assert.equal(otp.status, 200, JSON.stringify(otp.json));
  const v = await b.call("POST", "/api/auth/verify", { phone, code: otp.json.demoCode });
  assert.equal(v.status, 200, JSON.stringify(v.json));
  return v.json;
}

const KARTHIK_PHONE = "9000000022";
const MEENAKSHI_PHONE = "9000000021";
const PID = MEENAKSHI.patientId;
const base = `/api/me/patients/${PID}/cover`;

/** Collects the log lines written while `fn` runs. */
async function logsOf(fn: () => Promise<void>): Promise<string> {
  const lines: string[] = [];
  const keep = { log: console.log, error: console.error };
  console.log = (...a: unknown[]) => void lines.push(a.join(" "));
  console.error = console.log;
  try {
    await fn();
  } finally {
    Object.assign(console, keep);
  }
  return lines.join("\n");
}

test("CH-13.T5 start, as Karthik for Amma: the planned TKR from the referral, no card, the demo card offered", async () => {
  const s = setup();
  const b = browser(s.app);
  const me = await signIn(b, KARTHIK_PHONE);
  assert.ok(me.profiles.some((p: any) => p.patientId === PID && p.role === "family"));
  const r = await b.call("GET", `${base}/start?lang=ta-IN`);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(r.json.hospitals.some((h: any) => h.id === "h-banyan" && h.ownership === "private" && h.demo));
  assert.ok(r.json.hospitals.some((h: any) => h.id === "h-default" && h.ownership === "public"));
  assert.deepEqual(
    r.json.procedures.map((p: any) => p.id),
    ["tkr", "thr"],
  );
  assert.equal(r.json.procedures[0].name, "முழங்கால் மூட்டு மாற்று அறுவை சிகிச்சை");
  assert.equal(r.json.planned.procedureId, "tkr");
  assert.equal(r.json.planned.visitId, "v-meenakshi-3");
  assert.equal(r.json.planned.fromReferral, true);
  assert.equal(r.json.planned.doctor, "Dr Ananya Rao");
  assert.equal(r.json.defaultHospitalId, null, "found only in a referral: she picks the hospital");
  assert.equal(r.json.card, null);
  assert.equal(r.json.ageYears, 72);
  assert.equal(r.json.readCard, false, "zero keys: no photo reading");
  assert.deepEqual(r.json.demoCard, {
    scheme: "vay_vandana",
    last4: "4821",
    nameOnCard: "Meenakshi Sundaram",
  });
  assert.equal((await b.call("GET", `${base}/start?lang=xx-IN`)).status, 400);
});

test("CH-13.T5 the demo check: demo card, TKR at Banyan Tree, the four answers with sources, in Tamil too", async () => {
  const s = setup();
  const b = browser(s.app);
  await signIn(b, KARTHIK_PHONE);
  const saved = await b.call("PUT", `${base}/card`, {
    scheme: "pmjay",
    last4: "9999",
    nameOnCard: "Someone Else",
    method: "demo_card",
    mode: "demo",
    confirm: { method: "tap" },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  const card = saved.json.card;
  assert.deepEqual(
    [card.scheme, card.last4, card.nameOnCard, card.demo, card.mode],
    ["vay_vandana", "4821", "Meenakshi Sundaram", true, "demo"],
  );
  assert.deepEqual(card.by, { role: "family", relation: "son", you: true });
  const audit = s.db
    .prepare("SELECT actor, payload_json FROM audit_event WHERE type = 'cover_card_saved'")
    .all() as { actor: string; payload_json: string }[];
  assert.equal(audit.length, 1);
  assert.match(audit[0]!.actor, /^account:/);
  assert.deepEqual(JSON.parse(audit[0]!.payload_json), {
    patientId: PID,
    scheme: "vay_vandana",
    method: "demo_card",
    demo: true,
  });

  const r = await b.call("GET", `${base}?hospital=h-banyan&procedure=tkr&lang=en-IN`);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const res = r.json;
  assert.equal(res.status, "ok");
  assert.equal(res.audience, "patient");
  assert.deepEqual(
    res.answers.map((a: any) => a.id),
    ["cashless", "procedure", "cost", "preauth"],
  );
  const lines = res.answers.flatMap((a: any) => a.lines);
  const ref = lines.find((l: any) => l.key === "p3.a2.referralFound");
  assert.equal(ref.record.id, "v-meenakshi-3");
  assert.equal(ref.record.quote, "I am referring you to Orthopaedics for an opinion on knee replacement");
  assert.match(ref.record.label.text, /^Doctor-confirmed · Dr Ananya Rao · /);
  assert.ok(lines.some((l: any) => l.key === "p3.a2.committee"));
  assert.ok(lines.some((l: any) => /₹65,000/.test(l.text)));
  const pkg = res.facts.find((f: any) => f.id === "ka-joint-packages");
  assert.deepEqual([pkg.tag, pkg.dateText], ["N", "1 August 2025"]);
  assert.deepEqual(
    res.checklist.map((c: any) => [c.id, c.status]),
    [
      ["card", "have"],
      ["aadhaar", "missing"],
      ["referral", "have"],
      ["doctor_note", "missing"],
      ["xray", "have"], // CH-11 seeds her X-ray report (demo), so the checklist finds it
    ],
  );
  assert.match(res.draft.plain, /Ayushman Vay Vandana card \(PM-JAY, 70\+\), ending 4821 \(demo card\)/);
  for (const a of res.answers) {
    assert.equal(a.closing[0], "Indicative only; the scheme decides.");
    assert.match(a.closing[1], /Banyan Tree Orthopaedic Hospital.*1800 425 8330.*14555/);
  }
  assert.equal(res.eligibility, null);

  const ta = await b.call("GET", `${base}?hospital=h-banyan&procedure=tkr&lang=ta-IN`);
  assert.equal(ta.json.lang, "ta-IN");
  assert.equal(ta.json.closing[0], "இது தோராயமான தகவல் மட்டுமே; இறுதி முடிவு திட்டத்தினுடையது.");
  assert.ok(ta.json.say.some((x: string) => x.includes("₹65,000")));
  assert.match(ta.json.answers[0].title, /பணமில்லா சிகிச்சை/);

  // Meenakshi sees the card her son saved, and who saved it.
  const her = browser(s.app);
  await signIn(her, MEENAKSHI_PHONE);
  const start = await her.call("GET", `${base}/start`);
  assert.deepEqual(start.json.card.by, { role: "family", relation: "son", you: false });
  // Her own language by default: Tamil.
  assert.equal((await her.call("GET", `${base}?hospital=h-banyan&procedure=tkr`)).json.lang, "ta-IN");

  // Removing it: audited, gone.
  assert.deepEqual((await b.call("POST", `${base}/card/remove`, {})).json, { ok: true });
  assert.equal((await b.call("GET", `${base}/start`)).json.card, null);
  assert.equal(
    (s.db.prepare("SELECT COUNT(*) AS n FROM audit_event WHERE type = 'cover_card_removed'").get() as any).n,
    1,
  );
  // With no card: eligibility and the enrolment steps.
  const none = await b.call("GET", `${base}?hospital=h-banyan&lang=en-IN`);
  assert.equal(none.json.procedure.id, "tkr", "no procedure asked: the planned one");
  assert.equal(none.json.eligibility.lines[0].key, "p3.elig.all70");
});

test("CH-13.T5 errors: 401, 403, unknown hospital, bad query, unknown procedure, bad card", async () => {
  const s = setup();
  const nobody = browser(s.app);
  assert.equal((await nobody.call("GET", `${base}/start`)).status, 401);
  assert.equal((await nobody.call("PUT", `${base}/card`, {})).status, 401);
  const stranger = browser(s.app);
  await signIn(stranger, "9123400077");
  assert.equal((await stranger.call("GET", `${base}?hospital=h-banyan`)).status, 403);
  assert.equal(
    (await stranger.call("POST", `${base}/parse`, { text: "no card", lang: "en-IN" })).status,
    403,
  );
  assert.equal((await stranger.call("POST", `${base}/card/read`, PHOTO)).status, 403);

  const b = browser(s.app);
  await signIn(b, KARTHIK_PHONE);
  assert.equal((await b.call("GET", `${base}?hospital=h-nowhere`)).status, 404);
  assert.equal((await b.call("GET", `${base}?procedure=${"x".repeat(201)}`)).status, 400);
  const u = await b.call(
    "GET",
    `${base}?hospital=h-banyan&procedure=${encodeURIComponent("cataract operation")}`,
  );
  assert.equal(u.json.status, "unknown_procedure");
  assert.match(u.json.answers[0].lines[0].text, /I don't have this one yet; .*14555/);
  const bad = await b.call("PUT", `${base}/card`, {
    scheme: "pmjay",
    last4: "123456",
    nameOnCard: null,
    method: "voice",
    mode: "rules",
    confirm: { method: "voice" },
  });
  assert.equal(bad.status, 400, "never more than 4 characters");
  assert.equal(coverRows(s.db), 0);
  // The demo card exists only in demo mode.
  const off = setup({ DEMO_MODE: "off" });
  assert.throws(
    () =>
      createCover(off.deps).saveCard(
        PID,
        {
          scheme: "vay_vandana",
          last4: null,
          nameOnCard: null,
          method: "demo_card",
          mode: "demo",
          confirm: { method: "tap" },
        },
        "a-test",
      ),
    (e: ApiError) => e.status === 404,
  );
  assert.equal(createCover(off.deps).start(PID, "en-IN", "a-test").demoCard, null);
});

test("CH-13.T5 her words: rules first; the LLM only when they find nothing; nothing she said is logged", async () => {
  const s = setup();
  const b = browser(s.app);
  await signIn(b, KARTHIK_PHONE);
  let r: any;
  const logs = await logsOf(async () => {
    r = await b.call("POST", `${base}/parse`, { text: "ஆயுஷ்மான் அட்டை இருக்கு, 4821", lang: "ta-IN" });
  });
  assert.deepEqual(r.json, { scheme: "pmjay", last4: "4821", mode: "rules" });
  assert.ok(!logs.includes("ஆயுஷ்மான்") && !logs.includes("4821"), "her words never reach the logs");
  assert.match(logs, /"msg":"cover_parse","mode":"rules","found":true/);
  const none = await b.call("POST", `${base}/parse`, { text: "something else entirely", lang: "en-IN" });
  assert.deepEqual(none.json, { scheme: null, last4: null, mode: "none" });

  const { llm, calls } = fakeLlm({ parse_cover: { scheme: "pmjay", last4: null } });
  const live = setup({}, llm);
  const lb = browser(live.app);
  await signIn(lb, KARTHIK_PHONE);
  const l = await lb.call("POST", `${base}/parse`, {
    text: "the government card for the hospital",
    lang: "en-IN",
  });
  assert.deepEqual(l.json, { scheme: "pmjay", last4: null, mode: "live" });
  await lb.call("POST", `${base}/parse`, { text: "no card", lang: "en-IN" });
  assert.equal(calls.length, 1, "the rules answered the second one; no LLM call");
});

test("CH-13.T5 a card photo: 503 with zero keys; a fake LLM's number kept as the last 4 only, nowhere else", async () => {
  const s = setup();
  const b = browser(s.app);
  await signIn(b, KARTHIK_PHONE);
  const zero = await b.call("POST", `${base}/card/read`, PHOTO);
  assert.equal(zero.status, 503);
  assert.equal(zero.json.error.code, "llm_unavailable");

  const { llm } = fakeLlm({
    read_card: {
      scheme: "vay_vandana",
      nameOnCard: "Meenakshi Sundaram",
      cardNumber: "PMJAY-7700-1234-4821",
    },
  });
  const live = setup({}, llm);
  const lb = browser(live.app);
  await signIn(lb, KARTHIK_PHONE);
  let read: any;
  const logs = await logsOf(async () => {
    read = await lb.call("POST", `${base}/card/read`, PHOTO);
    // Her yes saves what was read: the last 4 only.
    await lb.call("PUT", `${base}/card`, {
      scheme: read.json.scheme,
      last4: read.json.last4,
      nameOnCard: read.json.nameOnCard,
      method: "photo",
      mode: "live",
      confirm: { method: "voice" },
    });
  });
  assert.deepEqual(read.json, {
    scheme: "vay_vandana",
    nameOnCard: "Meenakshi Sundaram",
    last4: "4821",
    mode: "live",
  });
  assert.ok(
    !logs.includes("7700") && !logs.includes("4821") && !logs.includes("AAAA"),
    "no number or photo logged",
  );
  assert.match(logs, /"msg":"cover_card_read","scheme":"vay_vandana","found":true/);
  const row = live.db.prepare("SELECT * FROM patient_cover").get() as Record<string, unknown>;
  assert.equal(row["card_last4"], "4821");
  assert.equal(row["read_mode"], "live");
  assert.equal(row["confirm_method"], "voice");
  assert.ok(!JSON.stringify(row).includes("7700"), "the full number is never stored");
  const auditText = JSON.stringify(live.db.prepare("SELECT payload_json FROM audit_event").all());
  assert.ok(!auditText.includes("4821"), "the audit has no card number");
});

test("CH-13.T5 the doctor panel: English, the doctor's hospital, and never a hidden visit", async () => {
  const s = setup();
  const panel = await coverPanel(s.deps, {
    patientId: PID,
    hospitalId: "h-banyan",
    procedure: "tkr",
    audience: "doctor",
    lang: "ta-IN",
  });
  assert.equal(panel.lang, "en-IN", "the doctor reads English");
  assert.equal(panel.audience, "doctor");
  assert.equal(panel.hospital?.id, "h-banyan");
  const keysOf = (r: CoverResult) => r.answers.flatMap((a) => a.lines.map((l) => l.key));
  assert.ok(keysOf(panel).includes("p3.a2.referralFound"));
  assert.ok(JSON.parse(JSON.stringify(panel)), "JSON-serialisable");

  // She hides the GP visit: the doctor no longer sees the referral; she still does.
  s.repos.visits.setHidden("v-meenakshi-3", true);
  const hidden = await coverPanel(s.deps, {
    patientId: PID,
    hospitalId: "h-banyan",
    procedure: "tkr",
    audience: "doctor",
    lang: "en-IN",
  });
  assert.ok(!keysOf(hidden).includes("p3.a2.referralFound"));
  assert.ok(keysOf(hidden).includes("p3.a2.referralMissing"));
  assert.equal(hidden.planned, null);
  assert.ok(!JSON.stringify(hidden).includes("v-meenakshi-3"), "nothing of the hidden visit");
  const mine = await coverPanel(s.deps, {
    patientId: PID,
    hospitalId: "h-banyan",
    procedure: null,
    audience: "patient",
    lang: "ta-IN",
  });
  assert.equal(mine.lang, "ta-IN");
  assert.ok(keysOf(mine).includes("p3.a2.referralFound"));

  // A guest doctor (no hospital): the general rules.
  const guest = await coverPanel(s.deps, {
    patientId: PID,
    hospitalId: null,
    procedure: "knee replacement",
    audience: "doctor",
    lang: "en-IN",
  });
  assert.equal(guest.hospital, null);
  assert.equal(guest.procedure?.id, "tkr");
  assert.match(guest.closing[1]!, /the hospital's Arogya Mitra desk/);
});
