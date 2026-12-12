import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  checkRxValues,
  checkVitals,
  contiguousSupport,
  coverage,
  groundList,
  isGrounded,
  numbersIn,
  tokens,
  valueSupported,
} from "./verify.ts";
import { toPatch } from "./stage-patch.ts";
import { ground, rulesFor } from "../../server/ai/stage-runner.ts";
import { DEMO, renderTranscript } from "../demo/script.ts";
import { emptyLlmVitals } from "../parse/findings.ts";
import { emptyNote } from "../schemas/note.ts";
import type { LlmFindings, LlmPlan, LlmQa, LlmRx, StageName } from "../schemas/llm.ts";

// Fever-only transcripts. The Hindi one is the server audit's SV-19 probe input (BUG-066).
const HI_FEVER = "डॉक्टर साहब चार दिन से बुखार है रात को ज़्यादा होता है";
const TA_FEVER = "டாக்டர், நாலு நாளா காய்ச்சல் இருக்கு, ராத்திரி அதிகமா இருக்கு.";
const KN_FEVER = "ಡಾಕ್ಟರೇ, ನಾಲ್ಕು ದಿನದಿಂದ ಜ್ವರ ಇದೆ, ರಾತ್ರಿ ಜಾಸ್ತಿ ಆಗುತ್ತೆ.";

function kept(sources: string[], input: string): string[] {
  return groundList(
    sources.map((sourceText) => ({ sourceText })),
    input,
  ).kept.map((i) => i.sourceText);
}

function rx(sourceText: string, fields: Partial<LlmRx>): LlmRx {
  return {
    sourceText,
    drugSpoken: "",
    generic: null,
    brand: null,
    form: null,
    strength: null,
    dose: null,
    frequency: null,
    pattern: null,
    timing: null,
    route: null,
    durationValue: null,
    durationUnit: null,
    instructions: null,
    ...fields,
  };
}

function plan(rows: LlmRx[]): LlmPlan {
  return { rx: rows, investigations: [], nursing: [], advice: [], followUp: null, referral: null };
}

test("tokens: Indic words keep their combining marks; NFKC, lower case, one form per number (BUG-066)", () => {
  assert.deepEqual(tokens("बुखार है।"), ["बुखार", "है"]);
  assert.deepEqual(tokens("காய்ச்சல் இருக்கு."), ["காய்ச்சல்", "இருக்கு"]);
  assert.deepEqual(tokens("ಜ್ವರ ಇದೆ,"), ["ಜ್ವರ", "ಇದೆ"]);
  assert.deepEqual(tokens("Fever, ２ DAYS!"), ["fever", "2", "days"]);
  // The same word in two encodings: Tamil "ko" as two vowel signs or one; a ZWJ inside a Marathi conjunct.
  assert.deepEqual(tokens("\u0B95\u0BC6\u0BBE"), tokens("\u0B95\u0BCA"));
  assert.deepEqual(tokens("दुसर\u094D\u200Dया"), tokens("दुसर\u094Dया"));
  assert.equal(tokens("दुसर\u094D\u200Dया").length, 1);
  // Digits of any script and number words compare as one number.
  assert.deepEqual(tokens("४ दिन"), ["4", "दिन"]);
  assert.deepEqual(tokens("grade two"), tokens("grade 2"));
});

test("grounding: both BUG-066 Hindi probes are dropped against the fever-only transcript", () => {
  // With combining marks stripped these scored 0.67 and 0.63 and were kept.
  assert.equal(isGrounded("सिर में दर्द है", HI_FEVER), false);
  assert.equal(isGrounded("खून की उल्टी हो रही है", HI_FEVER), false);
  assert.equal(coverage("सिर में दर्द है", HI_FEVER), 0.25);
  assert.deepEqual(kept(["चार दिन से बुखार है", "सिर में दर्द है", "खून की उल्टी हो रही है"], HI_FEVER), [
    "चार दिन से बुखार है",
  ]);
});

test("grounding: Tamil invented symptoms are dropped, the real quote is kept", () => {
  // Headache, vomiting blood: the old check kept both (0.60, 0.75).
  assert.deepEqual(kept(["நாலு நாளா காய்ச்சல் இருக்கு", "தலைவலி இருக்கு", "ரத்த வாந்தி இருக்கு"], TA_FEVER), [
    "நாலு நாளா காய்ச்சல் இருக்கு",
  ]);
});

test("grounding: Kannada invented symptoms are dropped, the real quote is kept", () => {
  // Headache, vomiting blood: the old check kept both (0.78, 0.71).
  assert.deepEqual(kept(["ನಾಲ್ಕು ದಿನದಿಂದ ಜ್ವರ ಇದೆ", "ತಲೆ ನೋವು ಜಾಸ್ತಿ ಆಗುತ್ತೆ", "ರಕ್ತ ವಾಂತಿ ಆಗುತ್ತೆ"], KN_FEVER), [
    "ನಾಲ್ಕು ದಿನದಿಂದ ಜ್ವರ ಇದೆ",
  ]);
  // A 3-word run is not enough on its own: coverage must reach 0.8 too (here 0.6).
  const headache = "ತಲೆ ನೋವು ಇದೆ, ರಾತ್ರಿ ಜಾಸ್ತಿ";
  assert.equal(contiguousSupport(headache, KN_FEVER), true);
  assert.equal(isGrounded(headache, KN_FEVER), false);
});

test("grounding: words that were said, but not in that order, are dropped", () => {
  // BUG-067's example: coverage 0.8, but no run of 3 words was said.
  const said = "Paracetamol 650 at night. Review after 5 days.";
  assert.equal(coverage("paracetamol 650 for 5 days", said), 0.8);
  assert.equal(contiguousSupport("paracetamol 650 for 5 days", said), false);
  assert.equal(isGrounded("paracetamol 650 for 5 days", said), false);
  // A negation moved onto the wrong symptom: every word was said.
  const hi = "दो दिन से खांसी है, बुखार नहीं है";
  assert.deepEqual(kept(["बुखार नहीं है", "खांसी नहीं है"], hi), ["बुखार नहीं है"]);
});

test("groundList returns the dropped items, not a count", () => {
  const a = { sourceText: "paracetamol 650 twice daily", id: 1 };
  const b = { sourceText: "azithromycin 500 once daily", id: 2 };
  const r = groundList([a, b], "Paracetamol 650 twice daily");
  assert.deepEqual(r.kept, [a]);
  assert.deepEqual(r.dropped, [b]);
  assert.equal(r.dropped[0], b);
});

test("grounding: a Q&A quote may span transcript lines (Tamil prompt example)", () => {
  // prompts/runtime/qa.md worked example: speaker tags and English lines sit between the quoted words.
  const transcript = [
    "unknown (ta-IN): காய்ச்சல் எத்தனை நாளா இருக்கு?",
    "[English: How many days have you had fever?]",
    "unknown (ta-IN): மூணு நாளா, ராத்திரி அதிகமா இருக்கு. இருமல் இருக்கா? ஆமா, வறட்டு இருமல்.",
    "[English: For three days, it is more at night. Do you have a cough? Yes, dry cough.]",
  ].join("\n");
  const item = (sourceText: string, question: string, answer: string, originalText: string) => ({
    sourceText,
    question,
    answer,
    originalText,
    originalLang: "ta-IN",
    speakerInferred: true,
    lowConfidenceTerms: [],
  });
  const turn = (speaker: "doctor" | "patient", english: string, original: string) => ({
    sourceText: original,
    speaker,
    english,
    original,
    originalLang: "ta-IN",
  });
  const qa: LlmQa = {
    chiefComplaint: "Fever for 3 days with dry cough",
    items: [
      item(
        "காய்ச்சல் எத்தனை நாளா இருக்கு? மூணு நாளா, ராத்திரி அதிகமா இருக்கு.",
        "Since when is the fever?",
        "3 days, worse at night.",
        "மூணு நாளா, ராத்திரி அதிகமா இருக்கு.",
      ),
      item("இருமல் இருக்கா? ஆமா, வறட்டு இருமல்.", "Any cough?", "Yes, dry cough.", "ஆமா, வறட்டு இருமல்."),
    ],
    turns: [
      turn("doctor", "How many days have you had the fever?", "காய்ச்சல் எத்தனை நாளா இருக்கு?"),
      turn("patient", "For three days. It is worse at night.", "மூணு நாளா, ராத்திரி அதிகமா இருக்கு."),
      turn("doctor", "Do you have a cough?", "இருமல் இருக்கா?"),
      turn("patient", "Yes, a dry cough.", "ஆமா, வறட்டு இருமல்."),
    ],
    mentioned: { allergies: [], currentMeds: [], chronic: [] },
  };
  const warnings: string[] = [];
  assert.deepEqual(ground("qa", qa, transcript, warnings), qa);
  assert.deepEqual(warnings, []);

  // An invented "Headache? Yes." is still dropped.
  const invented = item("தலைவலி இருக்கா? ஆமா.", "Any headache?", "Yes.", "ஆமா.");
  const out = ground("qa", { ...qa, items: [...qa.items, invented] }, transcript, warnings) as LlmQa;
  assert.deepEqual(out.items, qa.items);
  assert.deepEqual(warnings, ["Dropped 1 item(s) not found in what was said"]);
});

test("grounding: rules-mode Q&A keeps short exchanges split across transcript lines", () => {
  const transcript = renderTranscript([
    { speaker: "doctor", lang: "hi-IN", text: "Bukhar hai?" },
    { speaker: "patient", lang: "hi-IN", text: "Haan." },
    { speaker: "doctor", lang: "hi-IN", text: "Khansi?" },
    { speaker: "patient", lang: "hi-IN", text: "Haan, thodi." },
  ]);
  const qa = rulesFor("qa", transcript) as LlmQa;
  assert.deepEqual(
    qa.items.map((i) => i.sourceText),
    ["Bukhar hai? Haan.", "Khansi? Haan, thodi."],
  );
  const warnings: string[] = [];
  assert.deepEqual(ground("qa", qa, transcript, warnings), qa);
  assert.deepEqual(warnings, []);
  // Answers recombined across questions are still dropped.
  assert.deepEqual(kept(["Bukhar? Haan, thodi."], transcript), []);
});

test("grounding: rules findings with a number word keep their exam items", () => {
  // The rules parser quotes number-normalised text ("grade 2") from "grade two".
  const said = "Pulse eighty eight, pedal edema grade two, tonsils grade two enlarged, chest clear";
  const raw = rulesFor("findings", said) as LlmFindings;
  assert.deepEqual(
    raw.exam.map((e) => e.sourceText),
    ["pedal edema grade 2", "tonsils grade 2 enlarged", "chest clear"],
  );
  const warnings: string[] = [];
  assert.deepEqual(ground("findings", raw, said, warnings), raw);
  assert.deepEqual(warnings, []);
});

test("numbersIn: digits in any script, number words and fractions", () => {
  assert.deepEqual(numbersIn("Paracetamol 650 one tablet for ५ days"), [650, 1, 5]);
  assert.deepEqual(numbersIn("௫ நாள், ೧೦ ದಿನ"), [5, 10]);
  assert.deepEqual(numbersIn("BP 140/90"), [140, 90]);
  assert.deepEqual(numbersIn("½ tablet, 1½ tablet, 1/2 tablet"), [0.5, 1.5, 0.5]);
  assert.deepEqual(numbersIn("half tablet, aadhi goli, dedh goli, saadhe teen ml"), [0.5, 0.5, 1.5, 3.5]);
  // normalizeNumbers() alone reads this as "100.21 40 by 90": it ignores the comma after "two".
  assert.deepEqual(numbersIn("temp hundred point two, one forty by ninety"), [100.2, 140, 90]);
  assert.deepEqual(numbersIn("a tablet, do goli, for a week"), [1, 2, 1]);
  assert.deepEqual(numbersIn("twice a day, do not skip, once a week"), []);
  assert.deepEqual(numbersIn("half a tablet; one and a half tablets"), [0.5, 1.5]);
});

test("valueSupported: a/an/one/ek count as 1; weeks and months convert to days", () => {
  assert.equal(valueSupported(1, "one tablet twice daily"), true);
  assert.equal(valueSupported(1, "ek goli raat ko"), true);
  assert.equal(valueSupported(1, "a tablet at night"), true);
  assert.equal(valueSupported(1, "an injection now"), true);
  // "a" counts only before a unit: "twice a day" says nothing about 1 tablet or 1 week.
  assert.equal(valueSupported(1, "twice a day"), false);
  assert.equal(valueSupported(2, "do goli subah"), true);
  assert.equal(valueSupported(14, "for 2 weeks", "days"), true);
  assert.equal(valueSupported(30, "for 1 month", "days"), true);
  assert.equal(valueSupported(7, "for a week", "days"), true);
  assert.equal(valueSupported(30, "ek mahina", "days"), true);
  assert.equal(valueSupported(2, "do hafte", "weeks"), true);
  // A conversion needs the week or month word right after the number.
  assert.equal(valueSupported(7, "one tablet for 3 days", "days"), false);
  assert.equal(valueSupported(14, "2 tablets for 5 days", "days"), false);
  assert.equal(valueSupported(14, "for 2 weeks"), false);
  // A frequency is no course length; half a tablet is no 1.
  assert.equal(valueSupported(7, "Vitamin D3 60000 one sachet once a week", "days"), false);
  assert.equal(valueSupported(1, "half a tablet at night"), false);
});

test("Rx check: an invented duration for 'Cetirizine 10 at night' is nulled with a warning (BUG-067)", () => {
  const said = "Cetirizine 10 at night";
  const row = rx(said, {
    drugSpoken: "Cetirizine",
    generic: "Cetirizine",
    strength: "10 mg",
    frequency: "HS",
    pattern: "0-0-1",
    timing: "bedtime",
    durationValue: 7,
    durationUnit: "days",
  });
  const r = checkRxValues(row, said);
  // Nulled, never replaced; the unit goes with the value.
  assert.deepEqual(r.row, { ...row, durationValue: null, durationUnit: null });
  assert.deepEqual(r.nulled, ["duration"]);
  assert.deepEqual(r.warnings, ["Cetirizine: couldn't find duration 7 days in what was said — check"]);
  assert.equal(row.durationValue, 7, "the input row is not changed");
});

test("Rx check: '2 weeks' as 14 days and '1 month' as 30 days are accepted", () => {
  for (const [said, days] of [
    ["Clonazepam 0.5 one tablet at bedtime for 2 weeks", 14],
    ["Pantoprazole 40 one tablet before breakfast for 1 month", 30],
    ["Cetirizine 10 one tablet at night for a week", 7],
  ] as const) {
    const row = rx(said, { generic: "X", strength: said.split(" ")[1]!, dose: "1 tablet" });
    const r = checkRxValues({ ...row, durationValue: days, durationUnit: "days" }, said);
    assert.deepEqual(r.warnings, [], said);
    assert.equal(r.row.durationValue, days, said);
  }
});

test("Rx check: strength's leading number and each number in dose must be in the row's quote", () => {
  const cet = rx("Cetirizine 10 at night", { generic: "Cetirizine", strength: "20 mg" });
  const c = checkRxValues(cet, cet.sourceText);
  assert.equal(c.row.strength, null);
  assert.deepEqual(c.warnings, ["Cetirizine: couldn't find strength 20 mg in what was said — check"]);

  const said = "Paracetamol 650 one tablet twice daily for 5 days";
  const two = checkRxValues(
    rx(said, { generic: "Paracetamol", strength: "650 mg", dose: "2 tablets" }),
    said,
  );
  assert.equal(two.row.dose, null);
  assert.equal(two.row.strength, "650 mg");
  assert.deepEqual(two.warnings, ["Paracetamol: couldn't find dose 2 tablets in what was said — check"]);

  // A dose the doctor never gave ("Paracetamol 650" states none) is nulled, even written as words.
  const bare = "Paracetamol 650 twice daily for 5 days";
  const a = checkRxValues(rx(bare, { generic: "Paracetamol", strength: "650 mg", dose: "a tablet" }), bare);
  assert.equal(a.row.dose, null);
  assert.deepEqual(a.nulled, ["dose"]);

  // Fine as said: one tablet; half tablet; syrup strength with its per-5-ml part.
  assert.deepEqual(
    checkRxValues(rx(said, { generic: "P", strength: "650 mg", dose: "1 tablet" }), said).warnings,
    [],
  );
  const half = "Dolo 650 half tablet SOS for fever";
  assert.deepEqual(
    checkRxValues(rx(half, { generic: "P", strength: "650 mg", dose: "½ tablet" }), half).warnings,
    [],
  );
  const syrup = "Calpol 250 syrup 5 ml three times a day for 3 days";
  const s = rx(syrup, {
    generic: "P",
    strength: "250 mg/5 ml",
    dose: "5 ml",
    durationValue: 3,
    durationUnit: "days",
  });
  assert.deepEqual(checkRxValues(s, syrup).warnings, []);
});

test("Rx check via ground(): a fake LLM's invented duration is nulled and then blocks as missing", () => {
  const said = "Cetirizine 10 at night";
  const llm = plan([
    rx(said, {
      drugSpoken: "Cetirizine",
      generic: "Cetirizine",
      strength: "10 mg",
      frequency: "HS",
      pattern: "0-0-1",
      timing: "bedtime",
      durationValue: 7,
      durationUnit: "days",
    }),
  ]);
  const warnings: string[] = [];
  const out = ground("plan", llm, said, warnings) as LlmPlan;
  assert.equal(out.rx.length, 1, "the row is kept; only the value goes");
  assert.equal(out.rx[0]!.durationValue, null);
  assert.deepEqual(warnings, ["Cetirizine: couldn't find duration 7 days in what was said — check"]);
  const patch = toPatch("plan", out, "ai", randomUUID, { allergies: [] }, emptyNote());
  assert.ok(patch.stage === "plan");
  const missing = patch.rx[0]!.flags.filter((f) => f.kind === "missing_field").map((f) => f.field);
  assert.ok(missing.includes("duration"), JSON.stringify(missing));
});

test("Rx check via ground(): a quote that passes grounding doesn't vouch for its own invented number", () => {
  const said = "Paracetamol 650 one tablet twice daily after food for 5 days";
  const quote = "Paracetamol 650 one tablet twice daily after food for 7 days";
  const llm = plan([rx(quote, { generic: "Paracetamol", strength: "650 mg", dose: "1 tablet" })]);
  llm.rx[0]!.durationValue = 7;
  llm.rx[0]!.durationUnit = "days";
  const warnings: string[] = [];
  const out = ground("plan", llm, said, warnings) as LlmPlan;
  assert.equal(out.rx.length, 1);
  assert.equal(out.rx[0]!.durationValue, null);
  assert.equal(out.rx[0]!.strength, "650 mg");
  assert.deepEqual(warnings, ["Paracetamol: couldn't find duration 7 days in what was said — check"]);
});

test("vitals: a number that wasn't said is dropped with a warning; BP drops as a pair (BUG-067, Should)", () => {
  const said = "BP 140 by 90, pulse 88, temp 100.2, SpO2 97, RBS 180, throat congested";
  const r = checkVitals(
    {
      ...emptyLlmVitals(),
      bpSystolic: 150,
      bpDiastolic: 90,
      pulse: 92,
      tempValue: 100.2,
      tempUnit: "F",
      spo2: 97,
      sugarMgDl: 108,
      sugarType: "random",
    },
    said,
  );
  assert.deepEqual(r.vitals, { ...emptyLlmVitals(), tempValue: 100.2, tempUnit: "F", spo2: 97 });
  assert.deepEqual(r.warnings, [
    "Vitals: couldn't find BP 150/90 in what was said — check",
    "Vitals: couldn't find pulse 92 in what was said — check",
    "Vitals: couldn't find blood sugar 108 in what was said — check",
  ]);
});

test("vitals: temperature also accepts the °C/°F conversion of a spoken number, within 0.2", () => {
  const v = (tempValue: number, tempUnit: "F" | "C") => ({ ...emptyLlmVitals(), tempValue, tempUnit });
  assert.deepEqual(checkVitals(v(101.3, "F"), "temp 38.5").warnings, []);
  assert.deepEqual(checkVitals(v(38.5, "C"), "temp 38.5").warnings, []);
  assert.deepEqual(checkVitals(v(37.9, "C"), "temp 100.2").warnings, []);
  const off = checkVitals(v(101.6, "F"), "temp 38.5");
  assert.deepEqual(off.vitals, emptyLlmVitals());
  assert.deepEqual(off.warnings, ["Vitals: couldn't find temperature 101.6 °F in what was said — check"]);
});

test("golden: every stage of the sample consultation passes ground() unchanged", () => {
  const dx = `${DEMO.examine} ${DEMO.diagnose}`; // the Diagnosis tab files one dictation into both stages
  const cases: [StageName, string, ReturnType<typeof rulesFor>][] = [
    ["qa", renderTranscript(DEMO.talk), DEMO.qaOutput],
    ["findings", dx, rulesFor("findings", dx)],
    ["diagnosis", dx, rulesFor("diagnosis", dx)],
    ["findings", DEMO.examine, rulesFor("findings", DEMO.examine)], // as server/app.test.ts files them
    ["diagnosis", DEMO.diagnose, rulesFor("diagnosis", DEMO.diagnose)],
    ["plan", DEMO.plan, rulesFor("plan", DEMO.plan)],
    ["plan", DEMO.allergyTry, rulesFor("plan", DEMO.allergyTry)],
    ["plan", DEMO.fix, rulesFor("plan", DEMO.fix)],
  ];
  for (const [stage, input, raw] of cases) {
    const before = structuredClone(raw);
    const warnings: string[] = [];
    assert.deepEqual(ground(stage, raw, input, warnings), before, `${stage}: ${input.slice(0, 30)}`);
    assert.deepEqual(warnings, [], `${stage}: ${input.slice(0, 30)}`);
    assert.deepEqual(raw, before, "ground() does not change its input");
  }
  // Not vacuous: the fixtures do fill every section of the note.
  const qa = cases[0]![2] as LlmQa;
  assert.equal(qa.items.length + qa.turns.length, 12);
  assert.equal((cases[1]![2] as LlmFindings).exam.length, 4);
  assert.equal((cases[1]![2] as LlmFindings).vitals.bpSystolic, 140);
  const p = cases[5]![2] as LlmPlan;
  assert.deepEqual(
    [p.rx.length, p.investigations.length, p.nursing.length, p.advice.length, p.followUp ? 1 : 0],
    [2, 2, 1, 2, 1],
  );
  assert.equal((cases[6]![2] as LlmPlan).rx.length + (cases[7]![2] as LlmPlan).rx.length, 2);
});

test("golden (live stand-in): the plan prompt's worked example for the sample dictation passes unchanged", () => {
  // prompts/runtime/plan.md shows this output for (almost) DEMO.plan, so live mode returns much the same.
  const llm: LlmPlan = {
    rx: [
      rx("Paracetamol 650 one tablet twice daily after food for 5 days", {
        drugSpoken: "Paracetamol",
        generic: "Paracetamol",
        form: "tablet",
        strength: "650 mg",
        dose: "1 tablet",
        frequency: "BD",
        pattern: "1-0-1",
        timing: "after_food",
        route: "oral",
        durationValue: 5,
        durationUnit: "days",
      }),
      rx("Cetirizine 10 at night", {
        drugSpoken: "Cetirizine",
        generic: "Cetirizine",
        strength: "10 mg",
        frequency: "HS",
        pattern: "0-0-1",
        timing: "bedtime",
      }),
    ],
    investigations: [
      {
        sourceText: "Get CBC",
        name: "Complete blood count (CBC)",
        category: "lab",
        specifics: null,
        urgency: "routine",
      },
      {
        sourceText: "throat swab",
        name: "Throat swab culture",
        category: "lab",
        specifics: null,
        urgency: "routine",
      },
    ],
    nursing: [
      {
        sourceText: "Give injection diclofenac 75 IM stat",
        type: "injection",
        details: "Inj. Diclofenac 75 mg IM stat",
        drug: "Diclofenac",
        dose: "75 mg",
        route: "IM",
        when: "stat",
      },
    ],
    advice: [{ sourceText: "Warm saline gargles", text: "Warm saline gargles" }],
    followUp: {
      sourceText: "Review after 5 days, earlier if fever persists",
      afterValue: 5,
      afterUnit: "days",
      condition: "Earlier if fever persists",
    },
    referral: null,
  };
  const warnings: string[] = [];
  assert.deepEqual(ground("plan", llm, DEMO.plan, warnings), llm);
  assert.deepEqual(warnings, []);

  const findings: LlmFindings = {
    vitals: {
      ...emptyLlmVitals(),
      bpSystolic: 140,
      bpDiastolic: 90,
      pulse: 88,
      tempValue: 100.2,
      tempUnit: "F",
      spo2: 97,
    },
    exam: [
      { sourceText: "throat congested", system: "Throat", finding: "Throat congested" },
      { sourceText: "tonsils enlarged", system: "Throat", finding: "Tonsils enlarged" },
      { sourceText: "no exudate", system: "Throat", finding: "No exudate" },
      { sourceText: "chest clear", system: "Chest", finding: "Clear" },
    ],
    notes: null,
  };
  const dx = `${DEMO.examine} ${DEMO.diagnose}`;
  assert.deepEqual(ground("findings", findings, dx, warnings), findings);
  assert.deepEqual(warnings, []);
});
