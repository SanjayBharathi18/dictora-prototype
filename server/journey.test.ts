import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "./config.ts";
import { openDb } from "./db/connection.ts";
import { createRepos, todayIst } from "./db/repos.ts";
import { seedIfEmpty } from "./db/seed.ts";
import { loadPrompts } from "./ai/prompts.ts";
import { createApp } from "./app.ts";
import { applyPatch } from "../shared/clinical/stage-patch.ts";
import type { ConsultationNote } from "../shared/schemas/note.ts";
import { plannedProcedures } from "../shared/record/procedures.ts";
import { sendAheadText, BANNER } from "../shared/nearby/send-ahead.ts";
import { DEMO, renderTranscript } from "../shared/demo/script.ts";
import { KARTHIK, MEENAKSHI, VIKRAM } from "../shared/demo/meenakshi.ts";
import { AfterSurgeryResult, DISCHARGE_VISIT_ID, PLAN_DAYS_AGO } from "../shared/demo/knee-journey.ts";
import { daysAgo } from "./db/seed-helpers.ts";

/**
 * CH-16.R4: the knee journey of platform.md §5 as one API test, beats 1–10 in order on one app instance, with
 * zero keys. Every step uses the routes the pages use. The runbook (specs/quality/knee-journey-runbook.md)
 * gives the same beats as clicks.
 */

function setup() {
  const cfg = loadConfig({ DATA_DIR: ":memory:", DEMO_MODE: "on", TRUST_PROXY: "on" } as NodeJS.ProcessEnv);
  const db = openDb(":memory:");
  const repos = createRepos(db);
  seedIfEmpty({ cfg, db, repos });
  const app = createApp(
    { cfg, db, repos, llm: null, speech: null, prompts: loadPrompts() },
    { distDir: "__none__", ready: () => true },
  );
  /** One browser (its own address and cookie jar), as in server/p4share.test.ts. */
  const browser = (ip: string) => {
    const jar = new Map<string, string>();
    const call = async (method: string, path: string, body?: unknown) => {
      const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
      const res = await app.request(path, {
        method,
        headers: { "content-type": "application/json", "x-forwarded-for": ip, ...(cookie ? { cookie } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      for (const line of res.headers.getSetCookie()) {
        const pair = line.split(";")[0]!;
        const name = pair.slice(0, pair.indexOf("="));
        const value = pair.slice(pair.indexOf("=") + 1);
        if (!value || /max-age=0/i.test(line)) jar.delete(name);
        else jar.set(name, value);
      }
      const type = res.headers.get("content-type") ?? "";
      return { status: res.status, json: type.includes("json") ? ((await res.json()) as any) : null };
    };
    return { call };
  };
  return { db, repos, browser };
}
type Browser = ReturnType<ReturnType<typeof setup>["browser"]>;

async function signIn(b: Browser, phone: string) {
  const otp = await b.call("POST", "/api/auth/otp", { phone });
  assert.equal(otp.status, 200, JSON.stringify(otp.json));
  const v = await b.call("POST", "/api/auth/verify", { phone, code: otp.json.demoCode });
  assert.equal(v.status, 200, JSON.stringify(v.json));
}

/** A consult page's dictation for one stage: structure it (Rules or scripted), apply, save. */
async function dictate(b: Browser, visitId: string, stage: string, text: string, scripted = false) {
  const loaded = await b.call("GET", `/api/visits/${visitId}`);
  let note: ConsultationNote = loaded.json.note;
  const r = await b.call("POST", "/api/ai/structure", {
    visitId,
    stage,
    text,
    ...(scripted ? { scripted } : {}),
  });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  note = applyPatch(note, r.json.patch, { allergies: loaded.json.patient.allergies }).note;
  const put = await b.call("PUT", `/api/visits/${visitId}/note`, { note, version: loaded.json.version });
  assert.equal(put.status, 200, JSON.stringify(put.json));
  return { mode: r.json.mode as string, note };
}

const AMMA = `/api/me/patients/${MEENAKSHI.patientId}`;
/** Dr Vikram's reply in beat 7, dictated with Wispr Flow (the runbook's words). */
const VIKRAM_REPLY =
  "Do not take the old diclofenac. For pain, take paracetamol 650 after food; tramadol only if the pain is severe.";
const at = (hhmm: string) => encodeURIComponent(`${todayIst()}T${hhmm}:00+05:30`);

describe("the knee journey: beats 1–10 in order, zero keys (CH-16.R4)", () => {
  const s = setup();
  const karthik = s.browser("198.51.100.22");
  const her = s.browser("198.51.100.21");
  const vikram = s.browser("203.0.113.40");
  let access = "";
  let shareId = "";
  let consultId = "";

  it("beat 1: Karthik signs in with the demo code, opens Amma, switches to Tamil, and gets today", async () => {
    await signIn(karthik, KARTHIK.phone);
    const me = await karthik.call("GET", "/api/me");
    assert.deepEqual(
      me.json.profiles.map((p: any) => [p.patientId, p.role, p.relation, p.language]),
      [[MEENAKSHI.patientId, "family", "son", "ta-IN"]],
    );
    assert.equal(me.json.account.uiLanguage, "en-IN", "he reads the app in English first");
    const ta = await karthik.call("PATCH", "/api/me", { uiLanguage: "ta-IN" });
    assert.equal(ta.json.account.uiLanguage, "ta-IN");
    const today = await karthik.call("GET", `${AMMA}/today?now=${at("08:30")}`);
    assert.equal(today.status, 200);
    assert.deepEqual(
      today.json.doses
        .filter((d: any) => d.status === "due")
        .map((d: any) => [d.medicine, d.dueAt.slice(11, 16), d.visitId]),
      [
        ["Amlodipine", "08:00", "v-meenakshi-3"],
        ["Metformin", "08:00", "v-meenakshi-3"],
      ],
      "her GP's morning doses, due now",
    );
  });

  it("beat 2: she shares; Dr Vikram claims; she says ஆமா; his brief has her whole story", async () => {
    await signIn(her, MEENAKSHI.phone);
    const made = await her.call("POST", `${AMMA}/shares`, {});
    assert.equal(made.status, 201, JSON.stringify(made.json));
    shareId = made.json.share.id;
    assert.equal((await vikram.call("POST", "/api/auth/doctor", { doctorId: VIKRAM.id })).status, 200);
    const claim = await vikram.call("POST", "/api/record-access/claim", { code: made.json.code });
    assert.equal(claim.status, 200, JSON.stringify(claim.json));
    access = `/api/record-access/${claim.json.accessId}`;
    assert.equal((await vikram.call("GET", `${access}/brief`)).status, 403, "not before her yes");
    const yes = await her.call("POST", `${AMMA}/shares/${shareId}/decide`, {
      allow: true,
      method: "voice",
      transcript: "ஆமா",
      language: "ta-IN",
    });
    assert.equal(yes.status, 200, JSON.stringify(yes.json));

    const b = (await vikram.call("GET", `${access}/brief`)).json;
    const problems = b.problems.map((p: any) => p.text);
    for (const p of [
      "Type 2 diabetes mellitus",
      "Hypertension",
      "Primary osteoarthritis of the right knee, severe",
    ])
      assert.ok(problems.includes(p), p);
    assert.deepEqual(b.medicines.map((m: any) => m.text.split(" ")[0]).sort(), ["Amlodipine", "Metformin"]);
    assert.equal(b.allergies[0].text, "Sulfa drugs (rash)");
    assert.ok(
      b.results.some((r: any) => r.itemId === "ri-m-xray" && /right knee.*grade IV/.test(r.text)),
      "the KL IV X-ray report",
    );
    const loops = b.loops.map((l: any) => `${l.kind}: ${l.text}`);
    assert.ok(
      loops.some((l: string) => /^test: HbA1c/.test(l)),
      "HbA1c pending",
    );
    assert.ok(
      loops.some((l: string) => /^stopped: Diclofenac stopped/.test(l)),
      "diclofenac stopped",
    );
    assert.ok(
      loops.some((l: string) => /^watch: .*ankles swell/.test(l)),
      "BP and ankle watch",
    );
    assert.ok(
      loops.some((l: string) => /^referral: .*Orthopaedics/i.test(l)),
      "orthopaedics referral",
    );
    assert.equal(b.procedure.id, "tkr");
  });

  it("beat 3: he asks “any GI bleed history?” and gets her record's passages (Rules mode)", async () => {
    const a = await vikram.call("POST", `${access}/ask`, {
      question: "any GI bleed history?",
      lang: "en-IN",
    });
    assert.equal(a.status, 200, JSON.stringify(a.json));
    assert.equal(a.json.mode, "rules");
    assert.equal(a.json.passages[0].text, "Diagnosis (provisional): NSAID-related gastritis.");
    assert.ok(a.json.passages.some((p: any) => p.text.startsWith("Advice: Stop diclofenac")));
    assert.ok(
      a.json.passages.every((p: any) => p.label && p.date),
      "every passage names its source",
    );
  });

  it("beat 4: he starts a consult from her record, dictates the TKR plan (Rules mode) and confirms", async () => {
    const c = await vikram.call("POST", `${access}/consult`, {});
    assert.equal(c.status, 201, JSON.stringify(c.json));
    assert.equal(c.json.tokenNo, 501, "Banyan Tree tokens start at 501");
    consultId = c.json.visitId;
    const consent = await vikram.call("POST", `/api/visits/${consultId}/consent`, {
      given: true,
      method: "voice",
      language: "ta-IN",
      transcript: "ஆமாம்",
    });
    assert.equal(consent.status, 200, JSON.stringify(consent.json));
    assert.equal((await vikram.call("POST", `/api/visits/${consultId}/start`)).status, 200);
    await dictate(
      vikram,
      consultId,
      "diagnosis",
      "Primary osteoarthritis of the right knee, severe, KL grade 4.",
    );
    const plan = await dictate(
      vikram,
      consultId,
      "plan",
      "Right total knee replacement under PM-JAY. Physiotherapy before surgery. Review after 2 weeks.",
    );
    assert.equal(plan.mode, "rules");
    assert.deepEqual(plan.note.plan.rx, [], "no prescription row, so nothing blocks confirm");
    assert.deepEqual(
      plannedProcedures(plan.note).map((p) => [p.id, p.side]),
      [["tkr", "right"]],
    );
    const ok = await vikram.call("POST", `/api/visits/${consultId}/confirm`, {});
    assert.equal(ok.status, 200, JSON.stringify(ok.json));
    assert.equal(ok.json.visit.status, "done");
  });

  it("beat 5: after her yes to the P5 notice, both see knee replacements like hers at Banyan Tree", async () => {
    assert.equal((await vikram.call("GET", `${access}/similar`)).json.status, "notice_pending");
    const first = await karthik.call("GET", `${AMMA}/similar`);
    assert.equal(first.json.status, "notice_required");
    const yes = await karthik.call("POST", `${AMMA}/similar/notice`, {
      answer: "yes",
      method: "voice",
      heard: "ஆமாம்",
      language: "ta-IN",
    });
    assert.deepEqual(yes.json, { ok: true, answer: "yes" });
    const mine = (await karthik.call("GET", `${AMMA}/similar?lang=ta-IN`)).json;
    assert.equal(mine.status, "ok");
    assert.ok(mine.k >= 5, "k-anonymity of 5 or more");
    assert.equal(mine.summary.n, 30);
    assert.deepEqual(
      mine.summary.count,
      { kind: "exact", x: 23 },
      "walked with a stick or better by 6 weeks",
    );
    assert.ok(mine.cases.length > 0 && mine.cases.every((c: any) => c.similarity >= 80), "% match");
    assert.ok(
      mine.cases.every((c: any) => c.progress.some((p: any) => p.at === "6w")),
      "progress at 6 weeks",
    );
    assert.deepEqual(mine.labels, { demo: true, deidentified: true });
    const his = (await vikram.call("GET", `${access}/similar`)).json;
    assert.equal(his.status, "ok");
    assert.equal(his.audience, "doctor");
    assert.equal(his.cases.length, mine.cases.length);
  });

  it("beat 6: Karthik saves her card (demo): four answers, the referral found, ₹65,000 [N], indicative only", async () => {
    const card = await karthik.call("PUT", `${AMMA}/cover/card`, {
      scheme: "pmjay",
      last4: "0000",
      nameOnCard: "Demo",
      method: "demo_card",
      mode: "demo",
      confirm: { method: "tap" },
    });
    assert.equal(card.status, 200, JSON.stringify(card.json));
    assert.deepEqual(
      [card.json.card.scheme, card.json.card.last4, card.json.card.demo],
      ["vay_vandana", "4821", true],
    );
    const r = (await karthik.call("GET", `${AMMA}/cover?hospital=h-banyan&procedure=tkr&lang=en-IN`)).json;
    assert.equal(r.status, "ok");
    assert.deepEqual(
      r.answers.map((a: any) => a.id),
      ["cashless", "procedure", "cost", "preauth"],
    );
    const lines = r.answers.flatMap((a: any) => a.lines);
    assert.equal(lines.find((l: any) => l.key === "p3.a2.referralFound").record.id, "v-meenakshi-3");
    assert.ok(lines.some((l: any) => /₹65,000/.test(l.text)));
    assert.equal(r.facts.find((f: any) => f.id === "ka-joint-packages").tag, "N");
    for (const a of r.answers) assert.equal(a.closing[0], "Indicative only; the scheme decides.");
  });

  it("beat 7: After surgery (demo step): his consult moves back, the discharge visit is in her record", async () => {
    const res = await karthik.call("POST", "/api/demo/journey/after-surgery");
    assert.equal(res.status, 200, JSON.stringify(res.json));
    const step = AfterSurgeryResult.parse(res.json);
    assert.deepEqual(
      step.visits.map((v) => [v.kind, v.made, v.visitId, v.date]),
      [
        ["planning", "moved", consultId, daysAgo(PLAN_DAYS_AGO)],
        ["discharge", "added", DISCHARGE_VISIT_ID, daysAgo(7)],
      ],
    );
    assert.equal(step.label, "Demo: time skipped to after surgery");
    const record = (await karthik.call("GET", `${AMMA}/record`)).json;
    const dis = record.entries.find((e: any) => e.id === DISCHARGE_VISIT_ID);
    assert.deepEqual(
      [dis.title, dis.doctor, dis.demo, dis.rxCount],
      ["Status post right total knee replacement", "Dr Vikram Shetty", true, 7],
    );
  });

  it("beat 7: she asks in Tamil when to take the blood thinner: Dr Vikram's discharge row, quoted (Rules mode)", async () => {
    const a = await her.call("POST", `${AMMA}/ask`, { text: "இரத்தம் உறைதல் மாத்திரை எப்போது?", method: "voice" });
    assert.equal(a.status, 200, JSON.stringify(a.json));
    assert.equal(a.json.question.intent, "record");
    const [r] = a.json.replies;
    assert.deepEqual([r.answerKind, r.mode, r.lang], ["record", "rules", "ta-IN"]);
    assert.ok(r.text.startsWith("Dr Vikram Shetty எழுதிய மருந்துச் சீட்டிலிருந்து"), r.text);
    assert.ok(r.text.includes("APIXABAN 2.5 — 1 மாத்திரை, காலை மற்றும் இரவு, 14 நாட்கள்."), r.text);
    assert.deepEqual(
      [r.sources[0].visitId, r.sources[0].itemId, r.sources[0].doctor],
      [DISCHARGE_VISIT_ID, "j-dis-rx-apixaban", "Dr Vikram Shetty"],
      "the source: his discharge prescription",
    );
  });

  it("beat 7: “Can I take my old pain tablet?” goes to Dr Vikram with Dr Ananya's diclofenac stop; he replies; she sees it", async () => {
    const q = await her.call("POST", `${AMMA}/ask`, {
      text: "Can I take my old pain tablet?",
      method: "typed",
    });
    assert.deepEqual([q.json.question.intent, q.json.question.status], ["treatment", "forwarded"]);
    assert.equal(
      q.json.replies[0].text,
      "இதை Dr Vikram Shetty அவர்களுக்கு அனுப்பியுள்ளேன். பதில் இங்கே கிடைக்கும்.",
      "“I've sent this to Dr Vikram Shetty. You'll hear the reply here.”, never an answer (C16)",
    );
    assert.equal((await vikram.call("GET", "/api/doctor/inbox/count")).json.open, 1);
    const item = (await vikram.call("GET", "/api/doctor/inbox")).json.items[0];
    assert.deepEqual(
      [item.kind, item.text, item.english],
      ["forward", q.json.question.text, q.json.question.text],
    );
    assert.deepEqual(
      item.quotes.map((x: any) => [x.doctor, x.itemId]),
      [
        ["Dr Ananya Rao", "m1-advice-diclofenac"],
        ["Dr Vikram Shetty", "j-dis-rx-paracetamol"],
        ["Dr Vikram Shetty", "j-dis-rx-tramadol"],
      ],
      "her GP's “stop the diclofenac” first, then his pain medicines",
    );
    const preview = await vikram.call("POST", `/api/doctor/inbox/${item.id}/preview`, { text: VIKRAM_REPLY });
    assert.equal(preview.status, 200, JSON.stringify(preview.json));
    assert.deepEqual(
      [preview.json.lang, preview.json.mode, preview.json.translated],
      ["ta-IN", "none", null],
      "zero keys: she gets his English with a note",
    );
    const sent = await vikram.call("POST", `/api/doctor/inbox/${item.id}/reply`, {
      text: VIKRAM_REPLY,
      source: "wispr",
      translated: preview.json.translated,
      backTranslation: preview.json.backTranslation,
      token: preview.json.token,
    });
    assert.equal(sent.status, 200, JSON.stringify(sent.json));
    assert.equal(sent.json.item.status, "replied");
    assert.equal((await vikram.call("GET", "/api/doctor/inbox/count")).json.open, 0);

    const thread = (await her.call("GET", `${AMMA}/thread`)).json;
    assert.equal(thread.unseenReplies, 1, "her home and talk view show “Dr Vikram Shetty replied”");
    const reply = thread.messages.find((m: any) => m.kind === "reply");
    assert.deepEqual(
      [reply.doctor.name, reply.text, reply.translated],
      ["Dr Vikram Shetty", VIKRAM_REPLY, null],
    );
    assert.equal((await her.call("POST", `${AMMA}/thread/${reply.id}/seen`)).status, 200);
    assert.equal((await her.call("GET", `${AMMA}/thread`)).json.unseenReplies, 0);
  });

  it("beat 8: “What is DVT?” is searched only after her yes: the saved MedlinePlus copy, warned and credited", async () => {
    const q = await her.call("POST", `${AMMA}/ask`, { text: "What is DVT?", method: "typed" });
    assert.equal(q.json.question.intent, "education");
    assert.equal(q.json.next, "offer_education", "nothing fetched before she says yes");
    assert.equal(q.json.replies[0].answerKind, "offer");
    const yes = await her.call("POST", `${AMMA}/thread/${q.json.question.id}/education`, {
      yes: true,
      method: "voice",
    });
    assert.equal(yes.status, 200, JSON.stringify(yes.json));
    const [a] = yes.json.replies;
    assert.deepEqual([a.answerKind, a.mode], ["education", "saved"]);
    assert.ok(
      a.text.startsWith("இது பொதுவான தகவல், உங்கள் மருத்துவரிடமிருந்து வந்தது அல்ல."),
      "“This is general information, not from your doctor.” first",
    );
    assert.match(
      a.text,
      /Deep vein thrombosis, or DVT, is a blood clot/,
      "zero keys: the English saved copy",
    );
    const src = a.sources.find((x: any) => x.type === "education");
    assert.deepEqual([src.saved, src.source], [true, "MedlinePlus (U.S. National Library of Medicine)"]);
    assert.match(src.url, /^https:\/\/medlineplus\.gov\//);
  });

  it("beat 8: an emergency phrase gets the fixed 108 reply first, and an alert for each of her doctors", async () => {
    const e = await her.call("POST", `${AMMA}/ask`, { text: "நெஞ்சு வலிக்குது", method: "voice" });
    assert.equal(e.status, 200, JSON.stringify(e.json));
    assert.deepEqual([e.json.question.intent, e.json.question.emergency], ["emergency", "chest_pain"]);
    const [r] = e.json.replies;
    assert.deepEqual([r.answerKind, r.mode], ["emergency", "fixed"]);
    assert.equal(
      r.text,
      "இது அவசர நிலையாக இருக்கலாம். உடனே அருகிலுள்ள மருத்துவமனைக்குச் செல்லுங்கள், அல்லது 108-ஐ அழையுங்கள்.",
    );
    const alerts = s.db
      .prepare(
        "SELECT doctor_id AS d FROM thread_message WHERE kind = 'alert' AND demo = 0 ORDER BY doctor_id",
      )
      .all()
      .map((x: any) => x.d);
    assert.deepEqual(alerts, ["d-default", VIKRAM.id], "Dr Ananya Rao and Dr Vikram Shetty");
    const alert = (await vikram.call("GET", "/api/doctor/inbox")).json.items[0];
    assert.deepEqual([alert.kind, alert.status, alert.emergency], ["alert", "new", "chest_pain"]);
    assert.equal((await vikram.call("GET", "/api/doctor/inbox/count")).json.open, 1);
    assert.equal((await vikram.call("POST", `/api/doctor/inbox/${alert.id}/seen`)).status, 200);
    assert.equal((await vikram.call("GET", "/api/doctor/inbox/count")).json.open, 0);
  });

  it("beat 9: medicines near home: ranked, demo stock, all items or the missing one, the send-ahead text", async () => {
    const r = (await karthik.call("GET", `${AMMA}/nearby`)).json;
    assert.equal(r.status, "ok");
    assert.equal(r.home.pincode, "560011");
    assert.equal(r.visit.id, DISCHARGE_VISIT_ID, "the newest prescription: the discharge list");
    assert.equal(r.items.length, 7);
    assert.equal(r.labels.stock, "டெமோ இருப்பு", "Demo stock, in Tamil since beat 1");
    assert.match(
      r.pmjay?.url ?? "",
      /pib\.gov\.in/,
      "PM-JAY: medicines for 15 days after discharge, sourced",
    );
    const top = r.pharmacies[0];
    assert.deepEqual([top.name, top.complete], ["Shriniwas Medicals", true]);
    const partial = r.pharmacies.find((p: any) => !p.complete);
    const amlodipine = r.items.find((i: any) => i.key.startsWith("amlodipine"));
    assert.deepEqual(
      partial.missing.map((m: any) => m.itemId),
      [amlodipine.id],
      "Banyan Tree's pharmacy has all but her amlodipine",
    );
    const text = sendAheadText({
      ...r.prescription,
      lines: r.items.map((i: any) => i.asPrescribed),
      pharmacy: top.name,
    });
    assert.match(
      text,
      /^Prescription for Meenakshi Sundaram\nDr Vikram Shetty · Banyan Tree Orthopaedic Hospital/,
    );
    assert.match(text, /1\. Apixaban 2\.5 mg/);
    assert.ok(text.endsWith(BANNER));
  });

  it("beat 10: on the demo clock at 8 PM, “Did you take it?” ஆமா; his brief shows since last visit", async () => {
    const today = (await karthik.call("GET", `${AMMA}/today?now=${at("20:00")}`)).json;
    const due = today.doses.filter((d: any) => d.status === "due").map((d: any) => d.medicine);
    assert.deepEqual(due, ["Apixaban", "Metformin", "Paracetamol"], "the blood thinner among them");
    assert.ok(
      today.followUps.some((f: any) => f.visitId === DISCHARGE_VISIT_ID),
      "his 2-week review is within the week",
    );
    const apixaban = today.doses.find((d: any) => d.medicine === "Apixaban" && d.status === "due");
    const ci = await karthik.call("POST", `${AMMA}/checkins`, {
      visitId: apixaban.visitId,
      rxItemId: apixaban.rxItemId,
      dueAt: apixaban.dueAt,
      answer: "taken",
      method: "voice",
    });
    assert.equal(ci.status, 201, JSON.stringify(ci.json));
    const b = (await vikram.call("GET", `${access}/brief`)).json;
    assert.equal(b.since.atViewerHospital, true);
    assert.equal(b.since.from.visitId, DISCHARGE_VISIT_ID, "since his discharge visit");
    assert.deepEqual(b.since.doses, { taken: 1, notTaken: 0, unsure: 0 });
  });

  it("beat 10: “How is your knee today?” Better; his brief shows her feeling, questions and the alert", async () => {
    assert.equal((await her.call("GET", `${AMMA}/thread`)).json.feeling.ask, "knee");
    const f = await her.call("POST", `${AMMA}/feelings`, { feeling: "better", method: "voice" });
    assert.equal(f.status, 200, JSON.stringify(f.json));
    const since = (await vikram.call("GET", `${access}/brief`)).json.since;
    assert.deepEqual(
      since.feelings.map((x: any) => x.text),
      ["Felt better"],
    );
    assert.deepEqual(
      since.questions.map((x: any) => [x.text, x.status]),
      [
        ["இரத்தம் உறைதல் மாத்திரை எப்போது? (not translated)", "answered"],
        ["Can I take my old pain tablet?", "replied"],
        ["What is DVT?", "answered"],
        ["நெஞ்சு வலிக்குது (not translated)", "emergency"],
      ],
      "zero keys: her Tamil words go as they are, marked; the seeded demo thread is left out",
    );
    assert.deepEqual(
      since.alerts.map((x: any) => x.kind),
      ["chest_pain"],
    );
  });

  it("revoking the share: Dr Vikram's next request gets 403", async () => {
    const r = await her.call("POST", `${AMMA}/shares/${shareId}/revoke`, {});
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const denied = await vikram.call("GET", `${access}/brief`);
    assert.equal(denied.status, 403);
    assert.equal(denied.json.error.code, "share_revoked");
  });

  it("the Hindi judge tour still runs on the same instance (scripted)", async () => {
    const desk = s.browser("192.0.2.14");
    const tour = await desk.call("POST", "/api/demo/tour");
    assert.equal(tour.status, 200, JSON.stringify(tour.json));
    assert.equal(tour.json.patient.name, "Ramesh Kumar");
    const v = await desk.call("POST", "/api/visits", {
      patientId: tour.json.patient.id,
      tokenNo: tour.json.tokenNo,
    });
    assert.equal(v.status, 201, JSON.stringify(v.json));
    await desk.call("POST", `/api/visits/${v.json.id}/start`);
    const consent = { given: true, method: "tap", language: "hi-IN", transcript: null };
    assert.equal((await desk.call("POST", `/api/visits/${v.json.id}/consent`, consent)).status, 200);
    const qa = await dictate(desk, v.json.id, "qa", renderTranscript(DEMO.talk), true);
    assert.equal(qa.mode, "scripted");
    assert.equal(qa.note.qa.length, 4);
    await dictate(desk, v.json.id, "diagnosis", DEMO.diagnose, true);
    const plan = await dictate(desk, v.json.id, "plan", DEMO.plan, true);
    assert.equal(plan.note.plan.rx.length, 2);
  });
});
