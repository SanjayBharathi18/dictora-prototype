import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeNumbers } from "./numbers.ts";
import { parseQuickAdd } from "./quick-add.ts";
import { parseRxLine } from "./rx-line.ts";
import { parsePlan } from "./plan-router.ts";
import { parseFindings } from "./findings.ts";
import { rulesQa } from "./qa-rules.ts";
import { randomUUID } from "node:crypto";
import { toPatch } from "../clinical/stage-patch.ts";
import { emptyNote } from "../schemas/note.ts";
import { ground } from "../../server/ai/stage-runner.ts";
import type { LlmPlan } from "../schemas/llm.ts";

const rx = (line: string) => {
  const r = parseRxLine(line);
  assert.ok(r, `no row for "${line}"`);
  return r;
};

test("BUG-102: 'one and a half tablet' is 1½, and dedh / dhai / aadhi are read as said", () => {
  assert.equal(rx("Paracetamol 650 one and a half tablet SOS").dose, "1½ tablet");
  assert.equal(rx("Dolo 650 dedh goli raat ko").dose, "1½ tablet");
  assert.equal(rx("Calpol 250 dhai ml three times a day").dose, "2½ ml");
  assert.equal(rx("Dolo 650 aadhi goli SOS").dose, "½ tablet");
  assert.equal(rx("Dolo 650 half tablet SOS").dose, "½ tablet");
  assert.equal(rx("Paracetamol 650 one tablet twice daily for 5 days").dose, "1 tablet");
  // The grounding check now agrees with the parser instead of removing the dose.
  const said = "Paracetamol 650 one and a half tablet SOS";
  const warnings: string[] = [];
  const out = ground("plan", parsePlan(said), said, warnings) as LlmPlan;
  assert.equal(out.rx[0]!.dose, "1½ tablet");
  assert.deepEqual(warnings, []);
});

test("BUG-103: a comma ends a spoken decimal, so the next vital is kept", () => {
  assert.equal(normalizeNumbers("temp hundred point two, one forty by ninety"), "temp 100.2, 140 by 90");
  assert.equal(normalizeNumbers("temperature ninety nine point four"), "temperature 99.4");
  const f = parseFindings("Temp hundred point two, BP one forty by ninety, pulse eighty eight");
  assert.equal(f.vitals.tempValue, 100.2);
  assert.deepEqual([f.vitals.bpSystolic, f.vitals.bpDiastolic, f.vitals.pulse], [140, 90, 88]);
});

test("BUG-104: object keys are not number words", () => {
  assert.equal(
    normalizeNumbers("constructor toString valueOf hasOwnProperty"),
    "constructor toString valueOf hasOwnProperty",
  );
});

test("BUG-105: a stop instruction is advice, never a new prescription", () => {
  for (const said of ["Stop Pan 40", "Pan 40 band karo", "Discontinue Metformin", "Amlodipine band kar do"]) {
    const p = parsePlan(said);
    assert.equal(p.rx.length, 0, said);
    assert.equal(p.advice.length, 1, said);
  }
  const p = parsePlan("Stop Metformin. Start Glimepiride 1 mg once daily before breakfast for 1 month");
  assert.deepEqual(
    p.rx.map((r) => r.generic),
    ["Glimepiride"],
  );
  assert.equal(p.advice.length, 1);
});

test("BUG-106: once a day at night is a night dose", () => {
  for (const said of [
    "Cetirizine 10 one tablet once daily at night for 5 days",
    "Atorvastatin 10 once a day at bedtime for 1 month",
    "Amlodipine 5 raat ko ek baar 30 din",
  ]) {
    const r = rx(said);
    assert.equal(r.pattern, "0-0-1", said);
    assert.equal(r.frequency, "HS", said);
  }
  assert.equal(rx("Pantop 40 once daily before breakfast").pattern, "1-0-0");
});

test("BUG-107: oxygen by its short name is a nursing order", () => {
  const p = parsePlan("Give O2 at 2 litres per minute");
  assert.equal(p.nursing.length, 1);
  assert.equal(p.rx.length + p.advice.length, 0);
});

test("BUG-108: once every few days is not once a day", () => {
  const five = rx("Vitamin D3 60000 har 5 din mein 1 baar 8 hafte");
  assert.equal(five.frequency, "OTHER");
  assert.equal(five.instructions, "once every 5 days");
  assert.equal(rx("Forcan 150 every 3 days for 2 weeks").instructions, "once every 3 days");
  assert.equal(rx("Methotrexate 7.5 mg alternate days").instructions, "on alternate days");
  assert.equal(rx("Telma 40 din mein ek baar").frequency, "OD", "once a day still works");
});

test("BUG-109: 'abhi se' (from now on) is not STAT", () => {
  const r = rx("Pantop 40 abhi se roz subah 1 mahina");
  assert.notEqual(r.frequency, "STAT");
  assert.equal(r.frequency, "OD");
  assert.equal(rx("Inj Diclofenac 75 abhi").frequency, "STAT");
});

test("BUG-110: 'Avoid X and Y' keeps its 'avoid'", () => {
  assert.deepEqual(
    parsePlan("Avoid oily food and cold drinks").advice.map((a) => a.text),
    ["Avoid oily food and cold drinks"],
  );
  // Positive advice still splits into items.
  assert.equal(parsePlan("Warm saline gargles and steam inhalation").advice.length, 2);
});

test("BUG-111: common spellings of the time-of-day words", () => {
  assert.deepEqual(
    [rx("Pantop 40 subha 5 din").frequency, rx("Pantop 40 subha 5 din").pattern],
    ["OD", "1-0-0"],
  );
  assert.equal(rx("Metformin 500 subha sham 1 mahina").pattern, "1-0-1");
  assert.equal(rx("Shelcal 500 dupahar 1 goli 2 mahine").pattern, "0-1-0");
});

test("BUG-112: a meal named with the dose says when it is taken", () => {
  const at = (line: string) => {
    const r = rx(line);
    return `${r.frequency} ${r.pattern}`;
  };
  assert.equal(at("Pantop 40 before breakfast for 5 days"), "OD 1-0-0");
  assert.equal(at("Metformin 500 after dinner for 1 month"), "OD 0-0-1");
  assert.equal(at("Metformin 500 after breakfast and dinner for 1 month"), "BD 1-0-1");
  assert.equal(at("Metformin 500 after lunch and dinner for 1 month"), "BD 0-1-1");
  assert.equal(at("Vitamin C 500 after breakfast lunch and dinner for 10 days"), "TDS 1-1-1");
  assert.equal(at("Pantop 40 nashte se pehle 2 hafte"), "OD 1-0-0");
  assert.equal(at("Metformin 500 subah aur dinner ke baad 1 mahina"), "BD 1-0-1");
  assert.equal(at("Dolo 650 morning and afternoon for 3 days"), "BD 1-1-0");
  // A number said before the meal is still the strength.
  assert.equal(rx("Rosuvas 10 dinner ke baad 1 mahina").strength, "10");
  // An explicit count still wins; a bare "after food" says nothing about how often.
  assert.equal(at("Dolo 650 twice a day after breakfast and dinner for 3 days"), "BD 1-0-1");
  assert.equal(rx("Dolo 650 after food for 3 days").frequency, null);
  // Food timing is unchanged.
  assert.equal(rx("Pantop 40 before breakfast for 5 days").timing, "empty_stomach");
  assert.equal(rx("Metformin 500 after dinner for 1 month").timing, "after_food");
  assert.equal(rx("Metformin 500 subah aur dinner ke baad 1 mahina").timing, "after_food");
});

test("BUG-114: two items of different kinds joined by 'and' are both filed", () => {
  const p = (t: string) => {
    const r = parsePlan(t);
    return {
      rx: r.rx.map((x) => `${x.drugSpoken} ${x.frequency ?? ""}`.trim()),
      tests: r.investigations.map((x) => x.name),
      nursing: r.nursing.length,
      advice: r.advice.map((x) => x.text),
      followUp: r.followUp ? `${r.followUp.afterValue} ${r.followUp.afterUnit}` : null,
    };
  };
  const a = p("Dolo 650 twice a day for 3 days and review after 5 days");
  assert.deepEqual([a.rx, a.followUp], [["Dolo BD"], "5 days"]);
  const b = p("Dolo 650 SOS and get CBC");
  assert.deepEqual([b.rx, b.tests], [["Dolo SOS"], ["Complete blood count (CBC)"]]);
  const c = p("Get CBC and review after 5 days");
  assert.deepEqual([c.tests, c.followUp], [["Complete blood count (CBC)"], "5 days"]);
  const d = p("Inj TT 0.5 ml IM and get CBC");
  assert.deepEqual([d.nursing, d.tests], [1, ["Complete blood count (CBC)"]]);
  const e = p("Get CBC and steam inhalation twice a day");
  assert.deepEqual([e.tests, e.advice], [["Complete blood count (CBC)"], ["Steam inhalation twice a day"]]);
  const f = p("Dolo 650 twice a day and drink plenty of water");
  assert.deepEqual([f.rx, f.advice], [["Dolo BD"], ["Drink plenty of water"]]);
  const g = p("Steam inhalation aur review after 1 week");
  assert.deepEqual([g.advice, g.followUp], [["Steam inhalation"], "1 weeks"]);
});

test("BUG-114: words that carry on an item stay with it", () => {
  const fu = parsePlan("Review after 5 days and earlier if fever persists").followUp;
  assert.equal(fu?.condition, "Earlier if fever persists");
  const rx = parsePlan("Dolo 650 twice a day and at night for 3 days").rx;
  assert.equal(rx.length, 1);
  assert.deepEqual(parsePlan("Get CBC and ESR").investigations.length, 2);
  assert.equal(parsePlan("Check BP and sugar every 4 hours").nursing.length, 1);
  assert.deepEqual(
    parsePlan("Avoid oily food and cold drinks").advice.map((x) => x.text),
    ["Avoid oily food and cold drinks"],
  );
  assert.deepEqual(
    parsePlan("Steam inhalation and warm saline gargles").advice.map((x) => x.text),
    ["Steam inhalation", "Warm saline gargles"],
  );
});

test("BUG-115: quick add in Devanagari keeps the vowel signs and reads टोकन, साल, महिला and हिंदी", () => {
  assert.deepEqual(parseQuickAdd("टोकन 15, सुनीता देवी, 42 साल, महिला, हिंदी"), {
    tokenNo: 15,
    name: "सुनीता देवी",
    ageYears: 42,
    sex: "F",
    phone: null,
    abha: null,
    language: "hi-IN",
  });
  // Devanagari digits, "उम्र" before the age, a phone said in two groups.
  const r = parseQuickAdd("टोकन नंबर १२ रमेश कुमार उम्र ४५ पुरुष मोबाइल ९८४५० १२३४५");
  assert.equal(r.tokenNo, 12);
  assert.equal(r.name, "रमेश कुमार");
  assert.equal(r.ageYears, 45);
  assert.equal(r.sex, "M");
  assert.equal(r.phone, "9845012345");
});

test("BUG-115: an age said with its unit wins over a bare number before it", () => {
  const r = parseQuickAdd("15 Sunita Devi 42 years female Marathi");
  assert.equal(r.ageYears, 42);
  assert.equal(r.name, "Sunita Devi");
  assert.equal(r.sex, "F");
  assert.equal(r.language, "mr-IN");
});

test("BUG-009: browser-mic Hindi with no '?' and no English still pairs questions with answers", () => {
  const qa = rulesQa(
    [
      "unknown (hi-IN): आपको बुखार कब से है",
      "unknown (hi-IN): तीन दिन से",
      "unknown (hi-IN): कोई दवाई ले रहे हैं",
      "unknown (hi-IN): कोई नहीं",
    ].join("\n"),
  );
  assert.deepEqual(
    qa.turns.map((t) => t.speaker),
    ["doctor", "patient", "doctor", "patient"],
  );
  assert.deepEqual(
    qa.items.map((i) => [i.question, i.answer]),
    [
      ["आपको बुखार कब से है", "तीन दिन से"],
      ["कोई दवाई ले रहे हैं", "कोई नहीं"],
    ],
  );
});

test("BUG-009: with no question asked, each thing the patient said is its own item", () => {
  const qa = rulesQa(
    "unknown (hi-IN): Doctor sahab teen din se bukhar hai\nunknown (hi-IN): sar mein dard bhi hai",
  );
  assert.deepEqual(
    qa.items.map((i) => i.answer),
    ["Doctor sahab teen din se bukhar hai", "sar mein dard bhi hai"],
  );
});

test("BUG-010: the chief complaint, current medicines and long-term conditions come from what the patient said", () => {
  const qa = rulesQa(
    [
      "doctor (hi-IN): kya hua?",
      "patient (hi-IN): Doctor sahab, teen din se bukhar hai aur gale mein dard",
      "[English: Doctor, I have had fever for three days and a sore throat]",
      "doctor (hi-IN): koi dawai le rahe ho?",
      "patient (hi-IN): sugar ki dawai metformin leta hoon",
    ].join("\n"),
  );
  assert.equal(qa.chiefComplaint, "Fever for three days");
  assert.deepEqual(qa.mentioned.currentMeds, ["Metformin"]);
  assert.deepEqual(qa.mentioned.chronic, ["diabetes"]);
  // No English: the words as said.
  assert.equal(rulesQa("patient (hi-IN): मुझे तीन दिन से बुखार है").chiefComplaint, "तीन दिन से बुखार है");
});

test("BUG-010 / BUG-121: what the patient denies is not recorded; 'koi allergy nahi' names no allergen", () => {
  const qa = rulesQa(
    "patient (hi-IN): khansi nahi hai\npatient (hi-IN): koi allergy nahi hai\npatient (hi-IN): sugar nahi hai, BP ki dawai leta hoon",
  );
  assert.equal(qa.chiefComplaint, null);
  assert.deepEqual(qa.mentioned.allergies, []);
  assert.deepEqual(qa.mentioned.chronic, ["hypertension"]);
  assert.deepEqual(rulesQa("patient (hi-IN): mujhe penicillin se allergy hai").mentioned.allergies, [
    "penicillin",
  ]);
});

test("rules Q&A: 'Not translated' only on answers the speech service gave no English for", () => {
  const raw = rulesQa(
    [
      "unknown (ta-IN): காய்ச்சல் எத்தனை நாளா இருக்கு?",
      "[English: How many days have you had fever?]",
      "unknown (ta-IN): மூணு நாளா",
      "[English: For three days]",
      "unknown (hi-IN): खांसी कब से है",
      "unknown (hi-IN): दो दिन से",
    ].join("\n"),
  );
  const patch = toPatch("qa", raw, "rules", randomUUID, { allergies: [] }, emptyNote());
  assert.equal(patch.stage, "qa");
  if (patch.stage !== "qa") return;
  assert.deepEqual(
    patch.qa.map((q) => [q.answer, q.flags.some((f) => f.kind === "untranslated")]),
    [
      ["For three days", false],
      ["दो दिन से", true],
    ],
  );
});
