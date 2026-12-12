import { test } from "node:test";
import assert from "node:assert/strict";
import type { LangCode } from "../schemas/api.ts";
import { rxInstructionLine } from "../i18n/instructions.ts";
import { medicineTerms } from "./drug-classes.ts";
import {
  forwardTarget,
  isNextVisitQuestion,
  nextVisitAnswer,
  templateAnswer,
  treatmentQuotes,
} from "./answer-templates.ts";
import { TEST_APIXABAN, testRecord } from "./record-fixture.ts";

const TODAY = "2026-12-11";
const ask = (text: string, lang: LangCode = "ta-IN", data = testRecord(TODAY)) =>
  templateAnswer({ text, english: null, terms: medicineTerms(text), data, lang, today: TODAY });

test("CH-12.T4 demo check 1: 'when is the blood thinner?' in Tamil gives the apixaban row, with its source", () => {
  const a = ask("இரத்தம் உறைதல் மாத்திரை எப்போது?");
  assert.equal(a.kind, "medicines");
  const lines = a.text.split("\n");
  assert.match(lines[0]!, /^Dr Vikram Shetty எழுதிய மருந்துச் சீட்டிலிருந்து, .*2026:$/);
  assert.equal(lines[1], rxInstructionLine(TEST_APIXABAN, "ta-IN"));
  assert.equal(lines[1], "APIXABAN 2.5 — 1 மாத்திரை, காலை மற்றும் இரவு, 14 நாட்கள்.");
  assert.equal(lines.length, 2, "nothing else: no course end (it runs to 18 Dec)");
  assert.equal(
    a.english,
    "From Dr Vikram Shetty's prescription, 5 Dec 2026:\nAPIXABAN 2.5 — 1 tablet, morning and night, for 14 days.",
  );
  assert.deepEqual(a.sources, [
    {
      type: "record",
      sourceKey: "doctor_confirmed",
      doctor: "Dr Vikram Shetty",
      hospital: "Banyan Tree Orthopaedic Hospital",
      date: "2026-12-05",
      quote: "Apixaban 2.5 twice a day for 14 days",
      visitId: "t-discharge",
      itemId: "t-rx-apixaban",
    },
  ]);
  assert.deepEqual(
    a.rx.map((r) => r.id),
    ["t-rx-apixaban"],
  );
});

test("CH-12.T4 a medicine: the newest prescription of it, an ended course said, the doctor's stop advice quoted", () => {
  const a = ask("When do I take my pain tablet?", "en-IN");
  assert.equal(a.kind, "medicines");
  assert.deepEqual(a.text.split("\n"), [
    "From Dr Ananya Rao's prescription, 12 Oct 2026:",
    "PARACETAMOL 650 — 1 tablet, only when needed, for 1 month.",
    "This course ended on 10 Nov 2026.",
    "Dr Ananya Rao wrote, 13 Aug 2026: “Stop diclofenac: it caused the stomach burning.”",
  ]);
  assert.deepEqual(
    a.sources.map((s) => s.itemId),
    ["m3-rx-paracetamol", "m1-advice-diclofenac"],
  );
  const sugar = ask("sugar mathirai eppo saapidanum?");
  assert.equal(
    sugar.text.split("\n")[1],
    "METFORMIN 500 — 1 மாத்திரை, காலை மற்றும் இரவு, சாப்பிட்ட பிறகு, 3 மாதங்கள்.",
  );
  assert.deepEqual(
    sugar.sources.map((s) => s.itemId),
    ["m3-rx-metformin"],
    "October's metformin, not September's",
  );
});

test("CH-12.T4 next visit: each doctor's latest follow-up, the date worked out, the condition quoted", () => {
  for (const q of [
    "When is my next visit?",
    "அடுத்த முறை எப்போது வர வேண்டும்?",
    "agli baar kab aana hai?",
    "अगली बार कब आना है?",
    "మళ్ళీ ఎప్పుడు రావాలి?",
    "ಮುಂದಿನ ಭೇಟಿ ಯಾವಾಗ?",
    "আবার কবে আসতে হবে?",
    "पुढची भेट कधी आहे?",
  ])
    assert.ok(isNextVisitQuestion(q), q);
  assert.ok(!isNextVisitQuestion("When do I take the blood thinner?"));
  assert.ok(!isNextVisitQuestion("ரிப்போர்ட் எப்போ வரும்?"));

  const a = ask("When is my next visit?", "en-IN");
  assert.equal(a.kind, "next_visit");
  assert.deepEqual(a.text.split("\n"), [
    "Dr Vikram Shetty asked to see you again around 19 Dec 2026.",
    "“with an X-ray”",
    "Dr Ananya Rao asked to see you again: “after the orthopaedic opinion”.",
  ]);
  assert.deepEqual(
    a.sources.map((s) => s.itemId),
    ["t-followup", "m3-followup"],
  );
  const ta = ask("அடுத்த முறை எப்போது வர வேண்டும்?", "ta-IN", testRecord(TODAY, { discharge: false }));
  assert.equal(ta.text, "Dr Ananya Rao மீண்டும் வரச் சொன்னார்: “after the orthopaedic opinion”.");
  assert.equal(ta.english, "Dr Ananya Rao asked to see you again: “after the orthopaedic opinion”.");

  const late = nextVisitAnswer(testRecord(TODAY), "en-IN", "2027-01-10");
  assert.match(late!.text, /around 19 Dec 2026\. That date has passed\./);
});

test("CH-12.T4 other record questions: the matching lines, uploads labelled 'not checked by a doctor'", () => {
  const xray = ask("எக்ஸ்ரே என்ன சொல்லுது?", "ta-IN", testRecord(TODAY, { discharge: false }));
  assert.equal(xray.kind, "lines");
  const lines = xray.text.split("\n");
  assert.equal(lines[0], "உங்கள் பதிவில் இருப்பது:");
  assert.ok(lines.includes("“X-ray of both knees, standing: severe osteoarthritis of the right knee.”"));
  assert.ok(xray.sources.length >= 2 && xray.sources.length <= 3);
  assert.ok(xray.sources.every((s) => s.sourceKey === "doctor_confirmed"));

  const a1c = ask("What was my HbA1c?", "en-IN");
  assert.equal(a1c.kind, "lines");
  assert.ok(
    a1c.text.includes("Read by AI from your upload · not checked by a doctor: “Lab report: HbA1c 7.8 %”"),
    a1c.text,
  );
  assert.ok(a1c.sources.some((s) => s.sourceKey === "ai_read_upload" && s.itemId === "t-upload"));
});

test("CH-12.T4 nothing found: said plainly, with the offer to send it to her doctor", () => {
  const a = ask("What is my blood group?", "en-IN");
  assert.equal(a.kind, "nothing");
  assert.equal(
    a.text,
    "I could not find this in your record.\nShall I send your question to Dr Vikram Shetty?",
  );
  assert.deepEqual(a.sources, []);
  const ta = ask("என் ரத்த வகை என்ன?", "ta-IN", { visits: [], items: [] });
  assert.equal(ta.kind, "nothing");
  assert.equal(ta.text, "இது உங்கள் பதிவில் கிடைக்கவில்லை.\nஉங்கள் கேள்வியை உங்கள் மருத்துவருக்கு அனுப்பட்டுமா?");
  assert.equal(ask("When do I take warfarin?", "en-IN").kind, "nothing", "not her medicine: no guess");
});

test("CH-12.T4 demo check 2: 'my old pain tablet?' goes with the August diclofenac stop, to the doctor who prescribed", () => {
  const text = "Can I take my old pain tablet?";
  const data = testRecord(TODAY);
  const quotes = treatmentQuotes({
    text,
    english: null,
    terms: medicineTerms(text),
    data,
    recipient: { hospitalId: "h-default" },
  });
  assert.equal(quotes[0]?.itemId, "m1-advice-diclofenac");
  assert.equal(quotes[0]?.quote, "Please stop the diclofenac; it is causing the stomach burning");
  assert.equal(quotes[0]?.date, "2026-08-13");
  assert.equal(quotes[1]?.itemId, "m3-rx-paracetamol");
  assert.ok(quotes.length <= 3);
  assert.equal(forwardTarget(medicineTerms(text), data)?.doctorId, "d-default");
  assert.equal(forwardTarget(medicineTerms("Can I stop the blood thinner?"), data)?.doctorId, "d-vikram");
  assert.equal(
    forwardTarget(medicineTerms("My knee is swollen"), data)?.doctorId,
    "d-vikram",
    "else her latest",
  );
  assert.equal(forwardTarget(medicineTerms("anything"), { visits: [], items: [] }), null);
});

test("CH-12.T4 quotes for a forward keep a hidden visit from another hospital's doctor (C18)", () => {
  const text = "Can I stop the blood thinner?";
  const data = testRecord(TODAY, { hidden: true });
  const to = (hospitalId: string) =>
    treatmentQuotes({ text, english: null, terms: medicineTerms(text), data, recipient: { hospitalId } });
  assert.deepEqual(to("h-default"), [], "no other line is guessed in its place");
  assert.deepEqual(
    to("h-banyan").map((q) => q.itemId),
    ["t-rx-apixaban"],
  );
  const swollen = "My knee is swollen since yesterday";
  const knee = treatmentQuotes({
    text: swollen,
    english: null,
    terms: medicineTerms(swollen),
    data,
    recipient: { hospitalId: "h-default" },
  });
  assert.ok(
    knee.length > 0 && knee.length <= 2,
    "a question without a medicine: the lines sharing its words",
  );
  assert.ok(knee.every((q) => q.visitId !== "t-discharge"));
});
