import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ui as p2 } from "../../../shared/i18n/ui/p2.ts";
import { LANGUAGES } from "../../../shared/i18n/languages.ts";
import type { ThreadMessage } from "../../../shared/schemas/patient.ts";
import type { Dose } from "../../../shared/schemas/platform.ts";
import {
  bodyOf,
  educationSource,
  latestOffer,
  nextMedicine,
  openOffer,
  quickYesNo,
  repliedTo,
  shown,
  sourceLines,
  splitHeadline,
  spokenOf,
  suggestions,
  toneOf,
  tpOf,
  unseenReplies,
} from "./talk-text.ts";

const msg = (over: Partial<ThreadMessage>): ThreadMessage => ({
  id: "m",
  kind: "answer",
  parentId: null,
  at: "2026-12-10T10:00:00.000Z",
  lang: "ta-IN",
  text: "",
  english: null,
  translated: null,
  backTranslation: null,
  intent: null,
  mode: null,
  status: null,
  sources: [],
  answerKind: null,
  emergency: null,
  doctor: null,
  by: null,
  seen: false,
  demo: false,
  ...over,
});

test("every key the talk view builds is a p2 string in all seven languages", () => {
  const files = ["talk.ts", "talk-text.ts"].map((f) =>
    readFileSync(fileURLToPath(new URL(f, import.meta.url)), "utf8"),
  );
  const keys = new Set<string>();
  for (const src of files) for (const m of src.matchAll(/\btp\(\s*"([a-zA-Z0-9_.]+)"/g)) keys.add(m[1]!);
  for (const f of ["better", "same", "worse"]) keys.add(`feeling.${f}`);
  assert.ok(keys.size > 25, `found only ${keys.size} keys`);
  const dict = p2 as Record<string, Partial<Record<string, string>>>;
  for (const k of keys) {
    const entry = dict[`p2.${k}`];
    assert.ok(entry, `p2.${k} is missing`);
    for (const { code } of LANGUAGES) assert.ok(entry[code]?.trim(), `p2.${k} has no ${code}`);
  }
});

test("tp reads p2 keys; she sees questions, answers and replies, not forwards or alerts", () => {
  const seen: string[] = [];
  const tp = tpOf((k) => (seen.push(k), k));
  tp("talk.title");
  assert.deepEqual(seen, ["p2.talk.title"]);
  const rows = [
    msg({ id: "q", kind: "question" }),
    msg({ id: "a", kind: "answer" }),
    msg({ id: "f", kind: "forward" }),
    msg({ id: "al", kind: "alert" }),
    msg({ id: "r", kind: "reply" }),
    msg({ id: "fe", kind: "feeling" }),
  ];
  assert.deepEqual(
    shown(rows).map((m) => m.id),
    ["q", "a", "r"],
  );
});

test("each kind of answer has its own tone; education is general information", () => {
  assert.equal(toneOf(msg({ kind: "question" })), "question");
  assert.equal(toneOf(msg({ answerKind: "record" })), "record");
  assert.equal(toneOf(msg({ answerKind: "emergency" })), "emergency");
  assert.equal(toneOf(msg({ answerKind: "forwarded" })), "forwarded");
  assert.equal(toneOf(msg({ answerKind: "education" })), "general");
  assert.equal(toneOf(msg({ answerKind: "none" })), "plain");
  assert.equal(toneOf(msg({ kind: "reply" })), "reply");
});

test("a doctor's reply shows her translation, or the English with a note (zero keys)", () => {
  const translated = msg({ kind: "reply", text: "Do not take it.", translated: "அதை எடுக்க வேண்டாம்." });
  assert.deepEqual(bodyOf(translated, "ta-IN"), {
    text: "அதை எடுக்க வேண்டாம்.",
    lang: "ta-IN",
    englishNote: false,
  });
  const english = msg({ kind: "reply", text: "Do not take it." });
  assert.deepEqual(bodyOf(english, "ta-IN"), { text: "Do not take it.", lang: "en-IN", englishNote: true });
  assert.equal(bodyOf(english, "en-IN").englishNote, false, "Karthik reads English");
  assert.deepEqual(unseenReplies([english, msg({ kind: "reply", seen: true }), msg({ kind: "answer" })]), [
    english,
  ]);
});

test("general information is spoken only in her language: the warning and the title", () => {
  const edu = msg({
    answerKind: "education",
    text: "இது பொதுவான தகவல்\nஆழ் நரம்பு இரத்த உறைவு\nஆங்கிலத்தில்:\nDeep vein thrombosis is a clot.\nMedlinePlus",
  });
  assert.equal(spokenOf(edu, "ta-IN", "ஆங்கிலத்தில்:"), "இது பொதுவான தகவல்\nஆழ் நரம்பு இரத்த உறைவு");
  const translated = msg({ answerKind: "education", text: "எச்சரிக்கை\nதலைப்பு\nஉரை\nMedlinePlus" });
  assert.equal(spokenOf(translated, "ta-IN", "ஆங்கிலத்தில்:"), "எச்சரிக்கை\nதலைப்பு\nஉரை", "credit not said");
  assert.equal(spokenOf(msg({ answerKind: "record", text: "a\nb" }), "ta-IN", "x"), "a\nb");
});

test("an offer is open only while her question still waits for her answer", () => {
  const q = msg({ id: "q1", kind: "question", status: "offered" });
  const offer = msg({ id: "a1", parentId: "q1", answerKind: "offer" });
  const none = msg({ id: "a2", parentId: "q1", answerKind: "none" });
  assert.equal(openOffer([q, offer], offer), "education");
  assert.equal(openOffer([q, none], none), "forward");
  assert.equal(openOffer([{ ...q, status: "answered" }, offer], offer), null);
  assert.equal(openOffer([offer], offer), null);
});

test("every record line shows its source label; an upload is marked not checked", () => {
  const lines = sourceLines(
    [
      {
        type: "record",
        sourceKey: "doctor_confirmed",
        doctor: "Dr Vikram Shetty",
        hospital: "Banyan Tree Orthopaedic Hospital",
        date: "2026-12-04",
        quote: "Apixaban 2.5 mg twice a day for 14 days",
        visitId: "v1",
        itemId: null,
      },
      {
        type: "record",
        sourceKey: "ai_read_upload",
        doctor: null,
        hospital: null,
        date: "2026-12-01",
        quote: "HbA1c 7.8 %",
        visitId: null,
        itemId: "i1",
      },
      { type: "phrase", key: "p2.say.forwarded" },
    ],
    "en-IN",
  );
  assert.equal(lines.length, 2);
  assert.match(lines[0]!.label, /Dr Vikram Shetty/);
  assert.match(lines[0]!.label, /4 Dec 2026/);
  assert.equal(lines[0]!.notChecked, false);
  assert.equal(lines[1]!.notChecked, true);
  const edu = educationSource([
    {
      type: "education",
      topicId: "dvt",
      title: "Deep Vein Thrombosis",
      url: "https://medlineplus.gov/deepveinthrombosis.html",
      source: "MedlinePlus (U.S. National Library of Medicine)",
      retrieved: "2026-12-10",
      saved: true,
    },
  ]);
  assert.equal(edu?.url, "https://medlineplus.gov/deepveinthrombosis.html");
  assert.equal(educationSource([]), null);
});

test("a short spoken yes or no answers the open offer; a longer sentence is a new question", () => {
  const q = msg({ id: "q1", kind: "question", status: "offered" });
  const offer = msg({ id: "a1", parentId: "q1", answerKind: "offer" });
  assert.deepEqual(latestOffer([q, offer]), { answer: offer, kind: "education" });
  assert.equal(latestOffer([q, offer, msg({ id: "q2", kind: "question" })]), null, "she asked again");
  assert.equal(latestOffer([{ ...q, status: "answered" }, offer]), null);
  assert.equal(quickYesNo("ஆமா"), "yes");
  assert.equal(quickYesNo("haan"), "yes");
  assert.equal(quickYesNo("yes please"), "yes");
  assert.equal(quickYesNo("no thanks"), "no");
  assert.equal(quickYesNo("yes I want to know about my knee"), null);
  assert.equal(quickYesNo("When is my next visit?"), null);
});

test("the emergency card's headline is the reply's first sentence", () => {
  assert.deepEqual(splitHeadline("This could be an emergency. Go to the nearest hospital now or call 108."), {
    head: "This could be an emergency.",
    rest: "Go to the nearest hospital now or call 108.",
  });
  assert.deepEqual(splitHeadline("இது அவசர நிலையாக இருக்கலாம். உடனே 108-ஐ அழையுங்கள்.\nTele-MANAS 14416"), {
    head: "இது அவசர நிலையாக இருக்கலாம்.",
    rest: "உடனே 108-ஐ அழையுங்கள்.\nTele-MANAS 14416",
  });
  assert.deepEqual(splitHeadline("Call 108"), { head: "Call 108", rest: "" });
});

test("the suggestions ask about her next medicine, her next visit and her old pain tablet", () => {
  const dose = (medicine: string, status: Dose["status"]) => ({ medicine, status }) as Dose;
  assert.equal(nextMedicine([dose("Amlodipine", "taken"), dose("Apixaban", "due")]), "Apixaban");
  assert.equal(nextMedicine([dose("Amlodipine", "taken")]), "Amlodipine");
  assert.equal(nextMedicine([]), null);
  const tp = tpOf((k, v) => (v ? `${k}:${JSON.stringify(v)}` : k));
  assert.deepEqual(suggestions(tp, "Apixaban"), [
    'p2.talk.suggest.when:{"medicine":"Apixaban"}',
    "p2.talk.suggest.visit",
    "p2.talk.suggest.pain",
  ]);
  assert.equal(suggestions(tp, null).length, 2);
  for (const k of ["p2.talk.suggest.when", "p2.talk.suggest.visit", "p2.talk.suggest.pain"]) {
    const entry = (p2 as Record<string, Record<string, string>>)[k]!;
    for (const { code } of LANGUAGES) assert.ok(entry[code]?.trim(), `${k} ${code}`);
  }
});

test("a doctor's reply quotes the question it answers (reply, forward, question)", () => {
  const q = msg({ id: "q1", kind: "question", text: "Can I take my old pain tablet?" });
  const fwd = msg({ id: "f1", kind: "forward", parentId: "q1" });
  const reply = msg({ id: "r1", kind: "reply", parentId: "f1" });
  assert.equal(repliedTo([q, fwd, reply], reply), q);
  assert.equal(
    repliedTo([q, msg({ id: "r2", kind: "reply", parentId: "q1" })], msg({ kind: "reply", parentId: "q1" })),
    q,
  );
  assert.equal(repliedTo([reply], reply), null);
});
