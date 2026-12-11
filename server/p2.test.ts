import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "./config.ts";
import { openDb } from "./db/connection.ts";
import { createRepos } from "./db/repos.ts";
import { resetDemo, seedIfEmpty } from "./db/seed.ts";
import { seed as seedP2 } from "./db/seed-p2.ts";
import { loadPrompts } from "./ai/prompts.ts";
import { createApp } from "./app.ts";
import type { Deps } from "./http.ts";
import type { LlmCall } from "./ai/llm.ts";
import type { Speech } from "./speech.ts";
import { createThread } from "./patient/thread.ts";
import { createAssistant, type Asker } from "./patient/assistant.ts";
import { sinceFeelings, sinceThread } from "./patient/since-thread.ts";
import { createEducation, parseHealthTopics, savedTopic } from "./patient/education.ts";
import { addDoneVisit, daysAgo, freeToken } from "./db/seed-helpers.ts";
import { MEENAKSHI, KARTHIK, VIKRAM, BANYAN_TREE } from "../shared/demo/meenakshi.ts";
import { emptyNote } from "../shared/schemas/note.ts";
import { t } from "../shared/i18n/t.ts";
import { TEST_APIXABAN } from "../shared/patient/record-fixture.ts";
import type { AskResult } from "../shared/schemas/ask.ts";

/** CH-12: talk to my prescription and the doctor inbox, through the API. */
function setup(opts: { env?: Record<string, string>; llm?: LlmCall | null; speech?: Speech | null } = {}) {
  const cfg = loadConfig({ DATA_DIR: ":memory:", DEMO_MODE: "on", ...opts.env } as NodeJS.ProcessEnv);
  const db = openDb(":memory:");
  const repos = createRepos(db);
  seedIfEmpty({ cfg, db, repos });
  const deps: Deps = {
    cfg,
    db,
    repos,
    llm: opts.llm ?? null,
    speech: opts.speech ?? null,
    prompts: loadPrompts(),
  };
  const app = createApp(deps, { distDir: "__none__", ready: () => true });
  /** One browser: it keeps the cookies the server sets and sends them back, like a real one. */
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
      return { status: res.status, json: (await res.json()) as any };
    };
    return { call, jar };
  };
  return { cfg, db, repos, deps, browser };
}

type Setup = ReturnType<typeof setup>;
type Browser = ReturnType<Setup["browser"]>;

const count = (s: Setup, sql: string, ...args: unknown[]) =>
  (s.db.prepare(sql).get(...args) as { n: number }).n;

test("CH-12.T1 thread_message: the seed adds one labelled, sourced demo thread, and runs again without change", () => {
  const s = setup();
  const rows = createThread(s.db).list(MEENAKSHI.patientId);
  assert.deepEqual(
    rows.map((m) => [m.kind, m.lang, m.demo]),
    [
      ["question", "ta-IN", true],
      ["answer", "ta-IN", true],
    ],
  );
  const [q, a] = rows;
  assert.equal(q!.intent, "record");
  assert.equal(q!.by?.self, true, "she asked it herself");
  assert.equal(a!.parentId, q!.id);
  assert.equal(a!.mode, "rules");
  assert.match(a!.text, /^METFORMIN 500 — 1 மாத்திரை, காலை மற்றும் இரவு, சாப்பிட்ட பிறகு, 3 மாதங்கள்\.$/);
  assert.equal(a!.sources.length, 1, "C15: the answer names its source");
  const src = a!.sources[0]!;
  assert.equal(src.type, "record");
  if (src.type === "record") {
    assert.equal(src.sourceKey, "doctor_confirmed");
    assert.equal(src.doctor, s.cfg.DOCTOR_NAME);
    assert.equal(src.visitId, "v-meenakshi-3");
  }
  seedP2(s.db);
  seedP2(s.db);
  assert.equal(count(s, "SELECT COUNT(*) AS n FROM thread_message"), 2);
});

test("CH-12.T1 a demo reset clears her thread with her (the key cascades) and seeds it again", () => {
  const s = setup();
  const thread = createThread(s.db);
  thread.add({ patientId: MEENAKSHI.patientId, kind: "feeling", lang: "ta-IN", text: "better" });
  assert.equal(count(s, "SELECT COUNT(*) AS n FROM thread_message"), 3);
  resetDemo({ cfg: s.cfg, db: s.db, repos: s.repos });
  assert.equal(count(s, "SELECT COUNT(*) AS n FROM thread_message"), 2);
  assert.equal(count(s, "SELECT COUNT(*) AS n FROM thread_message WHERE demo = 0"), 0);
});

const PID = MEENAKSHI.patientId;
const ASK = `/api/me/patients/${PID}/ask`;

async function signIn(b: Browser, phone: string) {
  const otp = await b.call("POST", "/api/auth/otp", { phone });
  assert.equal(otp.status, 200, JSON.stringify(otp.json));
  const v = await b.call("POST", "/api/auth/verify", { phone, code: otp.json.demoCode });
  assert.equal(v.status, 200, JSON.stringify(v.json));
}

async function meenakshi(s: Setup): Promise<Browser> {
  const b = s.browser();
  await signIn(b, MEENAKSHI.phone);
  return b;
}

/** The brief's test apixaban prescription: a discharge from Dr Vikram six days ago (CH-16 builds the real one). */
function addDischarge(s: Setup, hidden = false): string {
  const note = emptyNote();
  note.plan.rx = [TEST_APIXABAN];
  note.diagnosis = [
    {
      id: "t-dx",
      sourceText: "Right total knee replacement",
      provenance: "doctor",
      flags: [],
      text: "Right total knee replacement",
      kind: "final",
    },
  ];
  const date = daysAgo(6);
  const { id } = addDoneVisit(s.repos, PID, date, freeToken(s.repos, date, 40), 300, note, {
    id: "t-discharge",
    hospitalId: BANYAN_TREE.id,
    doctorId: VIKRAM.id,
  });
  if (hidden) s.repos.visits.setHidden(id, true);
  return id;
}

/** A fake LLM and speech service that count their calls; each answers from the given functions. */
function fakes(o: {
  llm?: (label: string, user: string) => unknown;
  translate?: (text: string, from: string, to: string) => string;
}) {
  const calls: string[] = [];
  const llm: LlmCall = async ({ label, user, schema }) => {
    calls.push(`llm:${label}`);
    if (!o.llm) throw new Error("no llm");
    return schema.parse(o.llm(label, user));
  };
  const speech: Speech = {
    transcribe: async () => {
      throw new Error("not used");
    },
    translate: async (text, from, to) => {
      calls.push(`translate:${from}>${to}`);
      if (!o.translate) throw new Error("no speech");
      return o.translate(text, from, to);
    },
    speak: async () => [],
  };
  return { calls, llm: o.llm ? llm : null, speech: o.translate ? speech : null };
}

test("CH-12.T5 her thread: 401 without a sign-in, 403 for someone else's profile", async () => {
  const s = setup();
  const anon = s.browser();
  assert.equal((await anon.call("GET", `/api/me/patients/${PID}/thread`)).status, 401);
  assert.equal((await anon.call("POST", ASK, { text: "hello", method: "typed" })).status, 401);
  const stranger = s.browser();
  await signIn(stranger, "9876543210");
  for (const [m, path, body] of [
    ["GET", `/api/me/patients/${PID}/thread`, undefined],
    ["POST", ASK, { text: "நெஞ்சு வலிக்குது", method: "voice" }],
    ["POST", `/api/me/patients/${PID}/feelings`, { feeling: "better", method: "tap" }],
  ] as const)
    assert.equal((await stranger.call(m, path, body)).status, 403, path);
  assert.equal(count(s, "SELECT COUNT(*) AS n FROM thread_message WHERE kind = 'alert'"), 0);
  const b = await meenakshi(s);
  assert.equal((await b.call("POST", ASK, { text: "", method: "typed" })).status, 400);
  assert.equal((await b.call("POST", ASK, { text: "x".repeat(1001), method: "typed" })).status, 400);
});

test("CH-12.T5 demo check 5: 'நெஞ்சு வலிக்குது' gets the fixed 108 reply, an alert for each doctor, an audit; no AI", async () => {
  const f = fakes({ llm: () => ({ intent: "other", english: "", topic: null }), translate: (x) => x });
  const s = setup({ llm: f.llm, speech: f.speech });
  addDischarge(s);
  const b = await meenakshi(s);
  const res = await b.call("POST", ASK, { text: "நெஞ்சு வலிக்குது", method: "voice" });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.deepEqual(f.calls, [], "no AI, no translation (C17)");
  assert.equal(res.json.question.intent, "emergency");
  assert.equal(res.json.question.emergency, "chest_pain");
  const [answer] = res.json.replies;
  assert.equal(answer.answerKind, "emergency");
  assert.equal(answer.mode, "fixed");
  assert.equal(answer.text, t("p2.say.emergency", "ta-IN"));
  assert.match(answer.text, /108/);
  assert.equal(answer.english, "This could be an emergency. Go to the nearest hospital now or call 108.");
  assert.equal(res.json.next, null);
  const alerts = s.db
    .prepare("SELECT doctor_id, status FROM thread_message WHERE kind = 'alert' ORDER BY doctor_id")
    .all() as { doctor_id: string; status: string }[];
  assert.deepEqual(
    alerts.map((a) => [a.doctor_id, a.status]),
    [
      ["d-default", "new"],
      ["d-vikram", "new"],
    ],
  );
  const audit = s.db
    .prepare("SELECT payload_json, actor FROM audit_event WHERE type = 'p2_emergency'")
    .get() as {
    payload_json: string;
    actor: string;
  };
  assert.equal(audit.actor, "account:a-meenakshi");
  assert.equal(JSON.parse(audit.payload_json).kind, "chest_pain");
  assert.ok(!audit.payload_json.includes("வலி"), "her words are not in the audit");
});

test("CH-12.T5 self-harm adds Tele-MANAS 14416; the speech English is a second chance for the rules", async () => {
  const s = setup();
  const b = await meenakshi(s);
  const res = await b.call("POST", `${ASK}?lang=en-IN`, { text: "I want to end my life", method: "typed" });
  assert.equal(res.json.replies[0].emergency, "self_harm");
  assert.match(res.json.replies[0].text, /108/);
  assert.match(res.json.replies[0].text, /14416/);

  const f = fakes({ translate: () => "I have severe chest pain since morning" });
  const s2 = setup({ speech: f.speech });
  const b2 = await meenakshi(s2);
  const second = await b2.call("POST", ASK, { text: "காலையிலிருந்து ரொம்ப கஷ்டமா இருக்கு", method: "voice" });
  assert.equal(second.json.question.intent, "emergency");
  assert.equal(second.json.question.english, "I have severe chest pain since morning");
  const heard = await b2.call("POST", ASK, {
    text: "ஏதோ சரியில்லை",
    method: "voice",
    heardEnglish: "I can't breathe properly",
  });
  assert.equal(heard.json.question.emergency, "breathless");
});

test("CH-12.T5 demo check 1, zero keys: the Tamil blood-thinner question gets the apixaban row, sourced, in rules mode", async () => {
  const s = setup();
  addDischarge(s);
  const b = await meenakshi(s);
  const res = await b.call("POST", ASK, { text: "இரத்தம் உறைதல் மாத்திரை எப்போது?", method: "voice" });
  assert.equal(res.status, 200);
  const [a] = res.json.replies;
  assert.equal(res.json.question.intent, "record");
  assert.equal(res.json.question.english, null, "zero keys: not translated");
  assert.equal(a.mode, "rules");
  assert.equal(a.answerKind, "record");
  assert.equal(a.lang, "ta-IN");
  assert.ok(a.text.includes("APIXABAN 2.5 — 1 மாத்திரை, காலை மற்றும் இரவு, 14 நாட்கள்."), a.text);
  assert.ok(a.text.startsWith("Dr Vikram Shetty எழுதிய மருந்துச் சீட்டிலிருந்து"));
  assert.equal(a.sources[0].doctor, "Dr Vikram Shetty");
  assert.equal(a.sources[0].hospital, "Banyan Tree Orthopaedic Hospital");
  assert.equal(a.sources[0].quote, "Apixaban 2.5 twice a day for 14 days");
  assert.equal(res.json.next, null);

  const next = await b.call("POST", ASK, { text: "அடுத்த முறை எப்போது வர வேண்டும்?", method: "voice" });
  assert.ok(next.json.replies[0].text.includes("“after the orthopaedic opinion”"));
  const sugar = await b.call("POST", `${ASK}?lang=en-IN`, { text: "sugar mathirai eppo?", method: "typed" });
  assert.equal(sugar.json.replies[0].lang, "en-IN");
  assert.match(
    sugar.json.replies[0].text,
    /METFORMIN 500 — 1 tablet, morning and night, after food, for 3 months\./,
  );
});

test("CH-12.T5 demo check 2: 'Can I take my old pain tablet?' is forwarded with the diclofenac quote", async () => {
  const s = setup();
  const b = await meenakshi(s);
  const res = await b.call("POST", `${ASK}?lang=en-IN`, {
    text: "Can I take my old pain tablet?",
    method: "typed",
  });
  assert.equal(res.json.question.intent, "treatment");
  assert.equal(res.json.question.status, "forwarded");
  assert.equal(res.json.question.english, "Can I take my old pain tablet?");
  const [a] = res.json.replies;
  assert.equal(a.answerKind, "forwarded");
  assert.equal(a.text, `I've sent this to ${s.cfg.DOCTOR_NAME}. You'll hear the reply here.`);
  const fwd = createThread(s.db).children(res.json.question.id, "forward");
  assert.equal(fwd.length, 1);
  assert.equal(fwd[0]!.doctor?.id, "d-default");
  assert.equal(fwd[0]!.status, "open");
  const quote = fwd[0]!.sources[0]!;
  assert.equal(quote.type === "record" && quote.itemId, "m1-advice-diclofenac");
  assert.equal(count(s, "SELECT COUNT(*) AS n FROM audit_event WHERE type = 'p2_forward'"), 1);

  const ta = await b.call("POST", ASK, { text: "பழைய வலி மாத்திரை சாப்பிடலாமா?", method: "voice" });
  assert.equal(ta.json.question.intent, "treatment");
  assert.equal(ta.json.question.english, null, "zero keys: her words go as they are, marked not translated");
  assert.equal(ta.json.replies[0].text, t("p2.say.forwarded", "ta-IN", { doctor: s.cfg.DOCTOR_NAME }));
});

test("CH-12.T5 nothing found: offered to her doctor; 'yes' forwards it once", async () => {
  const s = setup();
  const b = await meenakshi(s);
  const res = await b.call("POST", `${ASK}?lang=en-IN`, { text: "When is my MRI scan?", method: "typed" });
  assert.equal(res.json.replies[0].answerKind, "none");
  assert.equal(res.json.next, "offer_forward");
  const qid = res.json.question.id;
  const yes = await b.call("POST", `/api/me/patients/${PID}/thread/${qid}/forward`, {});
  assert.equal(yes.status, 200);
  assert.equal(yes.json.replies[0].answerKind, "forwarded");
  assert.equal((await b.call("POST", `/api/me/patients/${PID}/thread/${qid}/forward`, {})).status, 409);
  assert.equal((await b.call("POST", `/api/me/patients/${PID}/thread/nope/forward`, {})).status, 404);
  const thanks = await b.call("POST", ASK, { text: "நன்றி", method: "voice" });
  assert.equal(thanks.json.replies[0].text, t("p2.say.other", "ta-IN"));
  const other = await b.call("POST", `/api/me/patients/${PID}/thread/${thanks.json.question.id}/forward`, {});
  assert.equal(other.status, 409, "only what was offered");
});

test("CH-12.T5 the daily feeling: tapped, or said in the ask box; today's shows on the thread", async () => {
  const s = setup();
  const b = await meenakshi(s);
  const thread0 = await b.call("GET", `/api/me/patients/${PID}/thread`);
  assert.equal(thread0.json.feeling.today, null);
  assert.equal(thread0.json.feeling.ask, "knee");
  assert.equal(thread0.json.unseenReplies, 0);
  const tap = await b.call("POST", `/api/me/patients/${PID}/feelings`, { feeling: "same", method: "tap" });
  assert.equal(tap.status, 200);
  assert.equal(
    (await b.call("POST", `/api/me/patients/${PID}/feelings`, { feeling: "meh", method: "tap" })).status,
    400,
  );
  const said = await b.call("POST", ASK, { text: "வலி குறைஞ்சிருக்கு", method: "voice" });
  assert.equal(said.json.replies[0].text, t("p2.say.feelingNoted", "ta-IN", { feeling: "நல்லா இருக்கு" }));
  const thread1 = await b.call("GET", `/api/me/patients/${PID}/thread`);
  assert.equal(thread1.json.feeling.today, "better");
});

test("CH-12.T5 Karthik asks for his mother: the thread is hers, his question is marked as his", async () => {
  const s = setup();
  const k = s.browser();
  await signIn(k, KARTHIK.phone);
  const res = await k.call("POST", ASK, { text: "When is her next visit?", method: "typed" });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.question.by.self, false);
  assert.equal(res.json.question.by.relation, "son");
  assert.equal(res.json.replies[0].lang, "en-IN", "his app reads English");
});

test("CH-12.T5 live: the ask engine's answer, translated under the checks; a failed check falls back to rules", async () => {
  const answer = "Take APIXABAN 2.5, 1 tablet in the morning and at night, for 14 days.";
  const engine = async (): Promise<AskResult> => ({
    answer,
    mode: "live",
    unanswerable: false,
    passages: [],
    citations: [
      {
        chunkId: "c1",
        sourceKey: "doctor_confirmed",
        label: "Doctor-confirmed",
        date: daysAgo(6),
        doctor: "Dr Vikram Shetty",
        visitId: "t-discharge",
        itemId: "t-rx-apixaban",
        quote: "Apixaban 2.5 twice a day for 14 days",
      },
    ],
  });
  const good = "APIXABAN 2.5, 1 மாத்திரை காலை மற்றும் இரவு, 14 நாட்கள் எடுத்துக்கொள்ளுங்கள்.";
  const run = async (translated: string) => {
    const f = fakes({
      llm: (label) => {
        if (label === "p2_intent")
          return { intent: "record", english: "When is the blood thinner?", topic: null };
        throw new Error("no translation by llm");
      },
      translate: (_x, from) => (from === "en-IN" ? translated : "When is the blood thinner tablet?"),
    });
    const s = setup({ llm: f.llm, speech: f.speech });
    addDischarge(s);
    const a = createAssistant(s.deps, { askRecord: engine });
    const who: Asker = {
      patientId: PID,
      accountId: MEENAKSHI.accountId,
      lang: "ta-IN",
      signal: new AbortController().signal,
      spend: () => {},
    };
    return {
      out: await a.ask(who, { text: "இரத்தம் உறைதல் மாத்திரை எப்போது?", method: "voice" }),
      calls: f.calls,
    };
  };
  const ok = await run(good);
  assert.equal(ok.out.question.english, "When is the blood thinner tablet?");
  assert.equal(ok.out.replies[0]!.mode, "live");
  assert.equal(ok.out.replies[0]!.text, good);
  assert.equal(ok.out.replies[0]!.english, answer);
  const src = ok.out.replies[0]!.sources[0]!;
  assert.equal(src.type === "record" && src.hospital, "Banyan Tree Orthopaedic Hospital");
  const bad = await run(good.replace("14", "10"));
  assert.equal(bad.out.replies[0]!.mode, "rules", "an unfaithful translation is not shown");
  assert.ok(bad.out.replies[0]!.text.includes("APIXABAN 2.5 — 1 மாத்திரை"));
});

test("CH-12.T5 the LLM may raise a question to treatment, never lower one", async () => {
  const f = fakes({
    llm: () => ({ intent: "treatment", english: "When do I take the blood thinner?", topic: null }),
  });
  const s = setup({ llm: f.llm });
  addDischarge(s);
  const b = await meenakshi(s);
  const up = await b.call("POST", `${ASK}?lang=en-IN`, {
    text: "When do I take the blood thinner?",
    method: "typed",
  });
  assert.equal(up.json.question.intent, "treatment");
  assert.match(up.json.replies[0].text, /^I've sent this to Dr Vikram Shetty\./);
  const f2 = fakes({ llm: () => ({ intent: "record", english: "x", topic: null }) });
  const s2 = setup({ llm: f2.llm });
  const b2 = await meenakshi(s2);
  const kept = await b2.call("POST", `${ASK}?lang=en-IN`, {
    text: "Can I take my old pain tablet?",
    method: "typed",
  });
  assert.equal(kept.json.question.intent, "treatment");
  assert.ok(!f2.calls.includes("llm:p2_intent"), "the rules said treatment: no call");
});

test("CH-12.T5 since last visit: her questions and alerts in English (or marked), her feelings; demo rows left out", async () => {
  const s = setup();
  const b = await meenakshi(s);
  const since = new Date(Date.now() - 60_000).toISOString();
  await b.call("POST", `${ASK}?lang=en-IN`, { text: "Can I take my old pain tablet?", method: "typed" });
  await b.call("POST", ASK, { text: "பழைய வலி மாத்திரை சாப்பிடலாமா?", method: "voice" });
  await b.call("POST", ASK, { text: "நெஞ்சு வலிக்குது", method: "voice" });
  await b.call("POST", `/api/me/patients/${PID}/feelings`, { feeling: "worse", method: "tap" });
  const out = sinceThread(s.deps, PID, since);
  assert.deepEqual(
    out.questions.map((q) => [q.text, q.status]),
    [
      ["Can I take my old pain tablet?", "forwarded"],
      ["பழைய வலி மாத்திரை சாப்பிடலாமா? (not translated)", "forwarded"],
      ["நெஞ்சு வலிக்குது (not translated)", "emergency"],
    ],
  );
  assert.deepEqual(
    out.alerts.map((a) => a.kind),
    ["chest_pain"],
  );
  assert.deepEqual(
    sinceFeelings(s.deps, PID, since).map((f) => f.text),
    ["worse"],
  );
  assert.deepEqual(
    sinceThread(s.deps, PID, "2000-01-01T00:00:00Z").questions.length,
    3,
    "the demo question is not",
  );
});

test("CH-12.T6 demo check 4, zero keys: 'What is DVT?', then yes, gives the warned, credited saved copy", async () => {
  const s = setup();
  const b = await meenakshi(s);
  const res = await b.call("POST", ASK, { text: "What is DVT?", method: "typed" });
  assert.equal(res.json.question.intent, "education");
  assert.equal(res.json.next, "offer_education");
  assert.equal(res.json.replies[0].answerKind, "offer");
  assert.equal(res.json.replies[0].text, t("p2.say.offerEducation", "ta-IN"));
  const qid = res.json.question.id;
  const url = `/api/me/patients/${PID}/thread/${qid}/education`;
  const yes = await b.call("POST", url, { yes: true, method: "tap" });
  assert.equal(yes.status, 200, JSON.stringify(yes.json));
  const [a] = yes.json.replies;
  assert.equal(a.answerKind, "education");
  assert.equal(a.mode, "saved");
  const lines = a.text.split("\n");
  assert.equal(lines[0], "இது பொதுவான தகவல், உங்கள் மருத்துவரிடமிருந்து வந்தது அல்ல.");
  assert.equal(lines[1], "ஆழ் நரம்பில் இரத்த உறைவு (DVT)");
  assert.equal(lines[2], t("p2.say.inEnglish", "ta-IN"));
  assert.ok(a.text.includes(savedTopic("dvt")!.summary), "the saved English text, as saved");
  assert.equal(lines.at(-1), "ஆதாரம்: MedlinePlus, அமெரிக்க தேசிய மருத்துவ நூலகம்");
  const src = a.sources.find((x: { type: string }) => x.type === "education");
  assert.deepEqual(src, {
    type: "education",
    topicId: "dvt",
    title: "Deep Vein Thrombosis",
    url: "https://medlineplus.gov/deepveinthrombosis.html",
    source: "MedlinePlus (U.S. National Library of Medicine)",
    retrieved: "2026-12-10",
    saved: true,
  });
  assert.equal((await b.call("POST", url, { yes: true, method: "tap" })).status, 409, "asked and answered");
  assert.equal(count(s, "SELECT COUNT(*) AS n FROM audit_event WHERE type = 'p2_education'"), 1);

  const again = await b.call("POST", `${ASK}?lang=en-IN`, {
    text: "What is a knee replacement?",
    method: "typed",
  });
  const no = await b.call(
    "POST",
    `/api/me/patients/${PID}/thread/${again.json.question.id}/education?lang=en-IN`,
    {
      yes: false,
      method: "voice",
    },
  );
  assert.equal(no.json.replies[0].answerKind, "declined");
  assert.equal(
    no.json.replies[0].text,
    "All right, I won't search. You can ask your doctor at your next visit.",
  );
  const record = await b.call("POST", ASK, { text: "sugar mathirai eppo?", method: "typed" });
  const notOffered = await b.call(
    "POST",
    `/api/me/patients/${PID}/thread/${record.json.question.id}/education`,
    {
      yes: true,
      method: "tap",
    },
  );
  assert.equal(notOffered.status, 409);
  assert.equal(notOffered.json.error.code, "not_offered");
});

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<nlmSearchResult><term>deep vein thrombosis</term><count>9</count><list num="9" start="0" per="1">
<document rank="0" url="https://medlineplus.gov/deepveinthrombosis.html">
<content name="title">&lt;span class="qt0"&gt;Deep&lt;/span&gt; &lt;span class="qt0"&gt;Vein&lt;/span&gt; Thrombosis</content>
<content name="FullSummary">&lt;p&gt;Deep vein thrombosis, or DVT, is a blood clot that forms in a vein deep in the body. Most deep vein clots occur in the lower leg or thigh.&lt;/p&gt;&lt;p&gt;Common symptoms are:&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Warmth and tenderness over the vein&lt;/li&gt;&lt;/ul&gt;</content>
</document></list></nlmSearchResult>`;

test("CH-12.T6 a MedlinePlus reply is read: its first topic, title and summary as plain lines", () => {
  assert.deepEqual(parseHealthTopics(XML), {
    title: "Deep Vein Thrombosis",
    url: "https://medlineplus.gov/deepveinthrombosis.html",
    summary:
      "Deep vein thrombosis, or DVT, is a blood clot that forms in a vein deep in the body. Most deep vein clots occur in the lower leg or thigh.\nCommon symptoms are:\n- Warmth and tenderness over the vein",
  });
  assert.equal(parseHealthTopics("<nlmSearchResult><count>0</count></nlmSearchResult>"), null);
  assert.equal(parseHealthTopics(XML.replace("https://medlineplus.gov", "https://evil.example")), null);
});

test("CH-12.T6 live: only the topic term goes out, with a timeout; only grounded sentences are kept, then translated", async () => {
  const seen: { url: string; signal: AbortSignal | null | undefined; headers: unknown }[] = [];
  const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    seen.push({ url: String(url), signal: init?.signal, headers: init?.headers });
    return new Response(XML, { status: 200 });
  }) as typeof fetch;
  let llmInput = "";
  const f = fakes({
    llm: (label, user) => {
      if (label === "p2_education") {
        llmInput = user;
        return {
          sentences: [
            {
              text: "DVT is a blood clot that forms in a vein deep in the body.",
              quote: "is a blood clot that forms in a vein deep in the body",
            },
            {
              text: "DVT is cured by apixaban in 14 days.",
              quote: "Most deep vein clots occur in the lower leg or thigh",
            },
          ],
        };
      }
      return { intent: "education", english: "What is DVT?", topic: "deep vein thrombosis" };
    },
    translate: (text, from, to) => (from === "en-IN" && to === "ta-IN" ? `[ta] ${text}` : text),
  });
  const s = setup({ llm: f.llm, speech: f.speech });
  const assistant = createAssistant(s.deps);
  const who: Asker = {
    patientId: PID,
    accountId: MEENAKSHI.accountId,
    lang: "ta-IN",
    signal: new AbortController().signal,
    spend: () => {},
  };
  const asked = await assistant.ask(who, { text: "மீனாட்சி சுந்தரம் கேட்கிறேன்: DVT என்றால் என்ன?", method: "voice" });
  assert.equal(asked.next, "offer_education");
  const out = await createEducation(s.deps, { fetch: fakeFetch }).answer(who, asked.question.id, {
    yes: true,
    method: "voice",
  });
  assert.equal(seen.length, 1);
  const u = new URL(seen[0]!.url);
  assert.equal(u.origin + u.pathname, "https://wsearch.nlm.nih.gov/ws/query");
  assert.deepEqual([...u.searchParams.keys()].sort(), ["db", "retmax", "term"]);
  assert.equal(u.searchParams.get("term"), "deep vein thrombosis", "the English topic term only");
  assert.ok(!seen[0]!.url.includes("%E0"), "none of her words (no Tamil) leave the server");
  assert.ok(seen[0]!.signal instanceof AbortSignal);
  assert.ok(llmInput.includes("Most deep vein clots occur"), "the LLM summarises the fetched text");
  const a = out[0]!;
  assert.equal(a.mode, "live");
  assert.ok(a.text.includes("[ta] DVT is a blood clot that forms in a vein deep in the body."));
  assert.ok(!a.text.includes("apixaban"), "an ungrounded sentence is dropped");
  assert.ok(a.text.startsWith(t("p2.say.educationWarning", "ta-IN")));
  const src = a.sources.find((x) => x.type === "education");
  assert.equal(src?.type === "education" && src.saved, false);
});

test("CH-12.T6 MedlinePlus slow or down: the saved copy, labelled saved", async () => {
  const hang = (async (_url: string | URL | Request, init?: RequestInit) =>
    new Promise<Response>((_, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("timeout", "TimeoutError")));
    })) as typeof fetch;
  const f = fakes({ llm: () => ({ sentences: [] }) });
  const s = setup({ llm: f.llm });
  const assistant = createAssistant(s.deps);
  const who: Asker = {
    patientId: PID,
    accountId: MEENAKSHI.accountId,
    lang: "en-IN",
    signal: new AbortController().signal,
    spend: () => {},
  };
  const asked = await assistant.ask(who, { text: "What is DVT?", method: "typed" });
  const started = Date.now();
  // AbortSignal.timeout does not hold the event loop open; a server's sockets do, a test needs a timer.
  const alive = setInterval(() => {}, 1000);
  const out = await createEducation(s.deps, { fetch: hang, timeoutMs: 50 })
    .answer(who, asked.question.id, { yes: true, method: "tap" })
    .finally(() => clearInterval(alive));
  assert.ok(Date.now() - started < 2000, "the timeout ends the wait");
  assert.equal(out[0]!.mode, "saved");
  assert.ok(out[0]!.text.includes("Deep vein thrombosis, or DVT, is a blood clot"));
  assert.ok(!out[0]!.text.includes(t("p2.say.inEnglish", "en-IN")), "no 'in English' note for English");
});

async function doctor(s: Setup, doctorId: string): Promise<Browser> {
  const b = s.browser();
  const res = await b.call("POST", "/api/auth/doctor", { doctorId });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  return b;
}

test("CH-12.T7 the inbox needs a signed-in doctor (401), and shows only rows addressed to them (404)", async () => {
  const s = setup();
  const anon = s.browser();
  assert.equal((await anon.call("GET", "/api/doctor/inbox")).status, 401);
  assert.equal((await anon.call("GET", "/api/doctor/inbox/count")).status, 401);
  assert.equal((await anon.call("POST", "/api/doctor/inbox/x/preview", { text: "hi" })).status, 401);
  const b = await meenakshi(s);
  const asked = await b.call("POST", `${ASK}?lang=en-IN`, {
    text: "Can I take my old pain tablet?",
    method: "typed",
  });
  const fwd = createThread(s.db).children(asked.json.question.id, "forward")[0]!;
  const vikram = await doctor(s, VIKRAM.id);
  assert.deepEqual((await vikram.call("GET", "/api/doctor/inbox")).json.items, []);
  assert.equal((await vikram.call("GET", "/api/doctor/inbox/count")).json.open, 0);
  assert.equal(
    (await vikram.call("POST", `/api/doctor/inbox/${fwd.id}/preview`, { text: "No." })).status,
    404,
  );
  const reply = { text: "No.", source: "typed", translated: null, backTranslation: null, token: null };
  assert.equal((await vikram.call("POST", `/api/doctor/inbox/${fwd.id}/reply`, reply)).status, 404);
  assert.equal(
    (await vikram.call("POST", `/api/doctor/inbox/${asked.json.question.id}/seen`, {})).status,
    404,
  );
});

test("CH-12.T7 demo checks 2 and 3: the forward in Dr Ananya's inbox; she replies by typing; Meenakshi sees it", async () => {
  const s = setup();
  const b = await meenakshi(s);
  await b.call("POST", `${ASK}?lang=en-IN`, { text: "Can I take my old pain tablet?", method: "typed" });
  const ananya = await doctor(s, "d-default");
  assert.equal((await ananya.call("GET", "/api/doctor/inbox/count")).json.open, 1);
  const { items } = (await ananya.call("GET", "/api/doctor/inbox")).json;
  assert.equal(items.length, 1);
  const item = items[0];
  assert.equal(item.kind, "forward");
  assert.equal(item.status, "open");
  assert.equal(item.patient.name, "Meenakshi Sundaram");
  assert.equal(item.patient.language, "ta-IN");
  assert.equal(item.askedBy, null);
  assert.equal(item.text, "Can I take my old pain tablet?");
  assert.equal(item.english, "Can I take my old pain tablet?");
  assert.equal(item.quotes[0].itemId, "m1-advice-diclofenac");
  assert.equal(item.quotes[0].quote, "Please stop the diclofenac; it is causing the stomach burning");

  const text = "Please do not take diclofenac. Take paracetamol 650 only when the pain is bad.";
  const preview = await ananya.call("POST", `/api/doctor/inbox/${item.id}/preview`, { text });
  assert.equal(preview.status, 200);
  assert.deepEqual(
    { ...preview.json, token: typeof preview.json.token },
    { lang: "ta-IN", translated: null, backTranslation: null, mode: "none", token: "string" },
    "zero keys: English only",
  );
  const sent = await ananya.call("POST", `/api/doctor/inbox/${item.id}/reply`, {
    text,
    source: "typed",
    translated: null,
    backTranslation: null,
    token: preview.json.token,
  });
  assert.equal(sent.status, 200, JSON.stringify(sent.json));
  assert.equal(sent.json.item.status, "replied");
  assert.equal(sent.json.item.replies[0].text, text);
  assert.equal(sent.json.item.replies[0].mode, "none");
  assert.equal((await ananya.call("GET", "/api/doctor/inbox/count")).json.open, 0);
  assert.equal(count(s, "SELECT COUNT(*) AS n FROM audit_event WHERE type = 'p2_reply'"), 1);

  const mine = await b.call("GET", `/api/me/patients/${PID}/thread`);
  assert.equal(mine.json.unseenReplies, 1);
  const r = mine.json.messages.find((m: { kind: string }) => m.kind === "reply");
  assert.equal(r.text, text);
  assert.equal(r.translated, null);
  assert.equal(r.doctor.name, s.cfg.DOCTOR_NAME);
  assert.equal(r.sources[0].type, "doctor");
  assert.equal((await b.call("POST", `/api/me/patients/${PID}/thread/${r.id}/seen`, {})).status, 200);
  assert.equal((await b.call("GET", `/api/me/patients/${PID}/thread`)).json.unseenReplies, 0);
  assert.equal((await b.call("POST", `/api/me/patients/${PID}/thread/${item.id}/seen`, {})).status, 404);
});

test("CH-12.T7 with keys: translation and back-translation in the preview; she gets exactly what was previewed", async () => {
  const f = fakes({
    translate: (text, from, to) =>
      from === "en-IN" && to === "ta-IN"
        ? "diclofenac வேண்டாம். வலி அதிகமாக இருந்தால் மட்டும் paracetamol 650 எடுங்கள்."
        : from === "ta-IN" && to === "en-IN"
          ? "Don't take diclofenac. Take paracetamol 650 only if the pain is severe."
          : text,
  });
  const s = setup({ speech: f.speech });
  const b = await meenakshi(s);
  await b.call("POST", `${ASK}?lang=en-IN`, { text: "Can I take my old pain tablet?", method: "typed" });
  const ananya = await doctor(s, "d-default");
  const [item] = (await ananya.call("GET", "/api/doctor/inbox")).json.items;
  const text = "Please do not take diclofenac. Take paracetamol 650 only when the pain is bad.";
  const p = (await ananya.call("POST", `/api/doctor/inbox/${item.id}/preview`, { text })).json;
  assert.equal(p.mode, "live");
  assert.match(p.translated, /paracetamol 650/);
  assert.equal(p.backTranslation, "Don't take diclofenac. Take paracetamol 650 only if the pain is severe.");
  const base = { text, source: "wispr", translated: p.translated, backTranslation: p.backTranslation };
  const stale = await ananya.call("POST", `/api/doctor/inbox/${item.id}/reply`, {
    ...base,
    translated: p.translated.replace("650", "1000"),
    token: p.token,
  });
  assert.equal(stale.status, 409);
  assert.equal(stale.json.error.code, "preview_stale");
  const changed = await ananya.call("POST", `/api/doctor/inbox/${item.id}/reply`, {
    ...base,
    text: `${text} Rest.`,
    token: p.token,
  });
  assert.equal(changed.status, 409, "the English changed after the preview");
  const noToken = await ananya.call("POST", `/api/doctor/inbox/${item.id}/reply`, { ...base, token: null });
  assert.equal(noToken.status, 409);
  const ok = await ananya.call("POST", `/api/doctor/inbox/${item.id}/reply`, { ...base, token: p.token });
  assert.equal(ok.status, 200);
  const reply = (await b.call("GET", `/api/me/patients/${PID}/thread`)).json.messages.find(
    (m: { kind: string }) => m.kind === "reply",
  );
  assert.equal(reply.translated, p.translated);
  assert.equal(reply.mode, "live");
  assert.equal(reply.lang, "ta-IN");
});

test("CH-12.T7 alerts come first, are marked seen, and say who asked", async () => {
  const s = setup();
  const k = s.browser();
  await signIn(k, KARTHIK.phone);
  await k.call("POST", ASK, { text: "When is her next visit?", method: "typed" });
  await k.call("POST", ASK, { text: "Can she stop the BP tablet?", method: "typed" });
  const b = await meenakshi(s);
  await b.call("POST", ASK, { text: "நெஞ்சு வலிக்குது", method: "voice" });
  const ananya = await doctor(s, "d-default");
  const { items } = (await ananya.call("GET", "/api/doctor/inbox")).json;
  assert.deepEqual(
    items.map((i: { kind: string; status: string }) => [i.kind, i.status]),
    [
      ["alert", "new"],
      ["forward", "open"],
    ],
  );
  assert.equal(items[0].emergency, "chest_pain");
  assert.equal(items[0].english, null, "zero keys: not translated");
  assert.equal(items[1].askedBy, "son");
  assert.equal((await ananya.call("GET", "/api/doctor/inbox/count")).json.open, 2);
  assert.equal((await ananya.call("POST", `/api/doctor/inbox/${items[0].id}/seen`, {})).status, 200);
  assert.equal((await ananya.call("GET", "/api/doctor/inbox/count")).json.open, 1);
  const again = (await ananya.call("GET", "/api/doctor/inbox")).json.items;
  assert.deepEqual(
    again.map((i: { kind: string; status: string }) => [i.kind, i.status]),
    [
      ["forward", "open"],
      ["alert", "seen"],
    ],
  );
});
