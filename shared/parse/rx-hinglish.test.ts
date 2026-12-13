// Hinglish prescriptions in rules mode.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { LlmRx } from "../schemas/llm.ts";
import { emptyNote } from "../schemas/note.ts";
import { applyPatch, toPatch } from "../clinical/stage-patch.ts";
import { findDrugs } from "../clinical/match.ts";
import { parseRxLine } from "./rx-line.ts";
import { parsePlan } from "./plan-router.ts";

type View = {
  generic: string | null;
  strength: string | null;
  dose: string | null;
  frequency: string | null;
  pattern: string | null;
  timing: string | null;
  duration: [number, string | null] | null;
};

function view(r: LlmRx | null | undefined): View {
  assert.ok(r, "expected an Rx row");
  return {
    generic: r.generic,
    strength: r.strength,
    dose: r.dose,
    frequency: r.frequency,
    pattern: r.pattern,
    timing: r.timing,
    duration: r.durationValue == null ? null : [r.durationValue, r.durationUnit],
  };
}

function only(text: string): LlmRx {
  const p = parsePlan(text);
  assert.equal(p.rx.length, 1, `one Rx row for "${text}"`);
  assert.deepEqual(p.advice, [], `nothing goes to advice for "${text}"`);
  return p.rx[0]!;
}

function flagKinds(text: string, allergies: string[] = []): string[] {
  const ctx = { allergies };
  const base = emptyNote();
  const note = applyPatch(base, toPatch("plan", parsePlan(text), "rules", randomUUID, ctx, base), ctx).note;
  assert.equal(note.plan.rx.length, 1);
  return note.plan.rx[0]!.flags.map((f) => `${f.kind}:${f.field}`).sort();
}

const none = { dose: null, timing: null, duration: null } as const;

// Spoken Hinglish prescriptions and the rows they must give.
const HINGLISH_ROWS: [string, View][] = [
  [
    "Pantop 40 ek goli subah khali pet 5 din",
    {
      generic: "Pantoprazole",
      strength: "40 mg",
      dose: "1 tablet",
      frequency: "OD",
      pattern: "1-0-0",
      timing: "empty_stomach",
      duration: [5, "days"],
    },
  ],
  [
    "Metformin 500 subah shaam khane ke baad 1 mahine",
    {
      generic: "Metformin",
      strength: "500 mg",
      dose: null,
      frequency: "BD",
      pattern: "1-0-1",
      timing: "after_food",
      duration: [1, "months"],
    },
  ],
  [
    "Amlodipine 5 roz subah",
    { ...none, generic: "Amlodipine", strength: "5 mg", frequency: "OD", pattern: "1-0-0" },
  ],
  // "rozana" says how often, not when: the pattern stays empty here (enrich fills its OD default).
  [
    "Telma 40 rozana ek",
    { ...none, generic: "Telmisartan", strength: "40 mg", frequency: "OD", pattern: null },
  ],
  [
    "Shelcal 500 dopahar ko 30 din",
    {
      ...none,
      generic: "Calcium + Vitamin D3",
      strength: "500 mg",
      frequency: "OD",
      pattern: "0-1-0",
      duration: [30, "days"],
    },
  ],
  // The table's two bare phrases need a drug in front: the parser only reads a line that names one.
  [
    "Paracetamol 500 subah dopahar shaam",
    { ...none, generic: "Paracetamol", strength: "500 mg", frequency: "TDS", pattern: "1-1-1" },
  ],
  [
    "Forcan 150 hafte mein ek baar",
    { ...none, generic: "Fluconazole", strength: "150 mg", frequency: "WEEKLY", pattern: null },
  ],
  [
    "Amoxicillin 500 one capsule four times a day",
    {
      ...none,
      generic: "Amoxicillin",
      strength: "500 mg",
      dose: "1 capsule",
      frequency: "QID",
      pattern: "1-1-1-1",
    },
  ],
];

for (const [input, want] of HINGLISH_ROWS) {
  test(`"${input}"`, () => {
    assert.deepEqual(view(parseRxLine(input)), want);
    assert.deepEqual(view(only(input)), want);
  });
}

test("a bare time phrase typed into the frequency cell (consult editRx path)", () => {
  // src/consult/main.ts re-parses `${rxDisplayName(rx)} ${typed}` with parsePlan.
  const tds = parsePlan("PARACETAMOL subah dopahar shaam").rx[0];
  assert.equal(tds?.frequency, "TDS");
  assert.equal(tds?.pattern, "1-1-1");
  const weekly = parsePlan("FLUCONAZOLE hafte mein ek baar").rx[0];
  assert.equal(weekly?.frequency, "WEEKLY");
});

test("'subah aur shaam', 'chaar baar' and 'sone se pehle'", () => {
  const bd = parseRxLine("Metformin 500 subah aur shaam khane ke baad")!;
  assert.equal(bd.frequency, "BD");
  assert.equal(bd.pattern, "1-0-1");
  const qid = parseRxLine("Paracetamol 500 chaar baar 3 din")!;
  assert.equal(qid.frequency, "QID");
  assert.equal(qid.pattern, "1-1-1-1");
  assert.equal(qid.strength, "500 mg");
  const hs = parseRxLine("Cetirizine 10 sone se pehle 5 din")!;
  assert.equal(hs.timing, "bedtime");
  assert.equal(hs.frequency, "HS");
  assert.equal(hs.pattern, "0-0-1");
});

test("two times of day are never read as one dose a day", () => {
  const morningNight = parseRxLine("Metformin 500 subah aur raat ko khane ke baad")!;
  assert.equal(morningNight.frequency, "BD");
  assert.equal(morningNight.pattern, "1-0-1");
  const noonNight = parseRxLine("Metformin 500 dopahar aur raat ko")!;
  assert.equal(noonNight.frequency, "BD");
  assert.equal(noonNight.pattern, "0-1-1");
  const night = parseRxLine("Cetirizine 10 raat ko ek baar")!;
  assert.equal(night.frequency, "HS");
  assert.equal(night.pattern, "0-0-1");
});

test("words that already worked still work", () => {
  assert.equal(parseRxLine("Cetirizine 10 raat ko 5 din")!.frequency, "HS");
  assert.equal(parseRxLine("Dolo 650 do baar 3 din")!.frequency, "BD");
  assert.equal(parseRxLine("Dolo 650 teen baar 3 din")!.frequency, "TDS");
  assert.equal(parseRxLine("Pantop 40 ek baar 5 din")!.frequency, "OD");
});

test('safety probe: "Pantop 40 subah 5 din" → OD, 1-0-0, 5 days', () => {
  assert.deepEqual(view(only("Pantop 40 subah 5 din")), {
    ...none,
    generic: "Pantoprazole",
    strength: "40 mg",
    frequency: "OD",
    pattern: "1-0-0",
    duration: [5, "days"],
  });
});

// "din mein" is how often, not how long.
const DIN_MEIN_ROWS: [string, View][] = [
  [
    "Cetirizine 10 din mein do baar 5 din",
    {
      ...none,
      generic: "Cetirizine",
      strength: "10 mg",
      frequency: "BD",
      pattern: "1-0-1",
      duration: [5, "days"],
    },
  ],
  [
    "Dolo 650 din mein teen baar 3 din",
    {
      ...none,
      generic: "Paracetamol",
      strength: "650 mg",
      frequency: "TDS",
      pattern: "1-1-1",
      duration: [3, "days"],
    },
  ],
  [
    "Azee 500 ek din mein ek 3 din",
    {
      ...none,
      generic: "Azithromycin",
      strength: "500 mg",
      frequency: "OD",
      pattern: null,
      duration: [3, "days"],
    },
  ],
];

for (const [input, want] of DIN_MEIN_ROWS) {
  test(`"${input}"`, () => {
    assert.deepEqual(view(parseRxLine(input)), want);
    assert.deepEqual(view(only(input)), want);
  });
}

test("the last duration in a clause wins (a spoken correction)", () => {
  const r = parseRxLine("Dolo 650 BD 3 din nahi 5 din")!;
  assert.deepEqual(r.durationValue, 5);
  assert.equal(r.durationUnit, "days");
});

test("a frequency or dose word after a number is not a strength", () => {
  const freq = parseRxLine("Dolo teen baar 3 din")!;
  assert.equal(freq.strength, null);
  assert.equal(freq.frequency, "TDS");
  const dose = parseRxLine("Pantop ek goli subah 5 din")!;
  assert.equal(dose.strength, null);
  assert.equal(dose.dose, "1 tablet");
  const weeks = parseRxLine("Shelcal 2 hafte")!;
  assert.equal(weeks.strength, null);
  assert.equal(weeks.durationValue, 2);
  assert.equal(weeks.durationUnit, "weeks");
});

// A medicine that is not in the formulary still gets an Rx row with flags.
test('"Vitamin D 60000 hafte mein ek baar 8 hafte" → one Rx row with flags', () => {
  const input = "Vitamin D 60000 hafte mein ek baar 8 hafte";
  const r = only(input);
  assert.equal(r.drugSpoken, "Vitamin D");
  assert.equal(r.sourceText, input);
  // No unit was said, so none is added.
  assert.deepEqual(view(r), {
    ...none,
    generic: null,
    strength: "60000",
    frequency: "WEEKLY",
    pattern: null,
    duration: [8, "weeks"],
  });
  assert.deepEqual(flagKinds(input), ["missing_field:dose", "not_in_formulary:drug"]);
});

test('"Tab Vitamin D3 60000 weekly for 8 weeks" keeps "D3" and the strength', () => {
  const input = "Tab Vitamin D3 60000 weekly for 8 weeks";
  const r = only(input);
  assert.equal(r.drugSpoken, "Vitamin D3");
  assert.equal(r.form, "tablet");
  assert.deepEqual(view(r), {
    ...none,
    generic: null,
    strength: "60000",
    frequency: "WEEKLY",
    pattern: null,
    duration: [8, "weeks"],
  });
  assert.deepEqual(flagKinds(input), ["missing_field:dose", "not_in_formulary:drug"]);
});

test("an Rx clause the parser cannot read still yields a row, never advice", () => {
  const r = only("Rx: same as before");
  assert.equal(r.drugSpoken, "same as before");
  assert.equal(r.sourceText, "Rx: same as before");
  assert.deepEqual(view(r), {
    ...none,
    generic: null,
    strength: null,
    frequency: null,
    pattern: null,
  });
  assert.deepEqual(flagKinds("Rx: same as before"), [
    "missing_field:dose",
    "missing_field:duration",
    "missing_field:frequency",
    "not_in_formulary:drug",
  ]);
});

// In "<unlisted name> 960 mg 1 tablet" the unit word was read as the medicine's name, so the
// allergy check never saw "Cotrimoxazole" and a sulfa allergy went unflagged.
test('"Cotrimoxazole 960 mg one tablet twice a day for 5 days" keeps the name, and her sulfa allergy is flagged', () => {
  const input = "Cotrimoxazole 960 mg one tablet twice a day for 5 days";
  const r = only(input);
  assert.equal(r.drugSpoken, "Cotrimoxazole");
  assert.equal(r.strength, "960 mg");
  assert.equal(r.dose, "1 tablet");
  assert.equal(r.frequency, "BD");
  assert.equal(r.generic, "Cotrimoxazole", "never another drug (Clotrimazole) by a fuzzy match");
  assert.ok(
    flagKinds(input, ["Sulfa drugs (rash)"]).some((k) => k.startsWith("allergy")),
    "the sulfa allergy is flagged",
  );
});

test("a unit word is never an unlisted medicine's name (mg, mcg, ml)", () => {
  assert.equal(only("Methylcobalamin 1500 mcg one tablet daily for 30 days").drugSpoken, "Methylcobalamin");
  assert.equal(only("Lactulose 15 ml two times a day for 7 days").drugSpoken, "Lactulose");
});

test("an unlisted name before its form word gets a row", () => {
  const eye = only("Moxifloxacin eye drops 4 times a day for 5 days");
  assert.equal(eye.drugSpoken, "Moxifloxacin eye drops");
  assert.equal(eye.form, "drops");
  assert.equal(eye.frequency, "QID");
  assert.equal(eye.durationValue, 5);
  const nose = only("Saline nasal drops 2 drops each nostril 3 times a day");
  assert.equal(nose.drugSpoken, "Saline nasal drops");
  assert.equal(nose.dose, "2 drops");
  assert.equal(nose.frequency, "TDS");
  const tab = only("Neurobion Forte 1 tab OD");
  assert.equal(tab.drugSpoken, "Neurobion Forte");
  assert.equal(tab.dose, "1 tablet");
  assert.equal(tab.frequency, "OD");
  assert.equal(tab.generic, null);
});

test("an unlisted medicine after 'and' gets its own row and its own duration", () => {
  const p = parsePlan("Paracetamol 650 BD for 3 days and Vitamin D 60000 weekly for 8 weeks");
  assert.deepEqual(
    p.rx.map((r) => [r.drugSpoken, r.frequency, r.durationValue, r.durationUnit]),
    [
      ["Paracetamol", "BD", 3, "days"],
      ["Vitamin D", "WEEKLY", 8, "weeks"],
    ],
  );
  assert.deepEqual(p.advice, []);
});

test("advice phrases never become an Rx row", () => {
  for (const advice of [
    "Avoid cold drinks and ice cream",
    "Stop all tablets",
    "Wear a cap in the sun",
    "Walk 30 minutes daily",
    "Drink 3 litres of water daily",
    "Salt less than 5 g daily",
    "Warm saline gargles 4 times a day",
    "Dolo 650 SOS, max 4 tablets a day",
  ]) {
    const p = parsePlan(advice);
    assert.ok(
      p.rx.every((r) => r.generic === "Paracetamol"),
      `"${advice}" made ${JSON.stringify(p.rx.map((r) => r.drugSpoken))}`,
    );
  }
  assert.equal(parsePlan("Dolo 650 SOS, max 4 tablets a day").rx.length, 1);
  // Still one advice item, as before: "Ice cream" alone would lose its "avoid".
  assert.deepEqual(
    parsePlan("Avoid cold drinks and ice cream").advice.map((a) => a.text),
    ["Avoid cold drinks and ice cream"],
  );
});

// Short brands and stop phrases.
test('"Give O2 at 2 litres per minute" creates no medicine', () => {
  const p = parsePlan("Give O2 at 2 litres per minute");
  assert.deepEqual(p.rx, []);
  assert.ok(p.nursing.every((n) => n.drug === null));
  assert.deepEqual(findDrugs("Give O2 at 2 litres per minute"), []);
});

test('"Pan masala band karo" creates no medicine', () => {
  const p = parsePlan("Pan masala band karo");
  assert.deepEqual(p.rx, []);
  assert.deepEqual(findDrugs("Pan masala band karo"), []);
});

test("other non-medicine uses of O2 and pan", () => {
  for (const text of [
    "O2 sat 97 percent on room air",
    "Start O2 at 4 L per min via nasal prongs",
    "Patient chews pan daily",
    "Garam pani se gargle karo",
    "Pan parag aur gutka band",
    "O2 SOS if breathless",
    "Pan roz mat khao",
  ]) {
    assert.deepEqual(findDrugs(text), [], text);
    assert.deepEqual(parsePlan(text).rx, [], text);
  }
});

test("a brand of 3 characters or fewer counts near a form word, strength or dose word", () => {
  const generic = (text: string) => findDrugs(text).map((h) => h.entry.generic);
  assert.deepEqual(generic("Tab Pan"), ["Pantoprazole"]);
  assert.deepEqual(generic("Pan 40 OD"), ["Pantoprazole"]);
  assert.deepEqual(generic("Pan forty OD"), ["Pantoprazole"]);
  assert.deepEqual(generic("Pan ek goli subah"), ["Pantoprazole"]);
  assert.deepEqual(generic("Mox 500 TDS"), ["Amoxicillin"]);
  assert.deepEqual(generic("O2 200 BD"), ["Ofloxacin + Ornidazole"]);
  assert.deepEqual(generic("Inj TT 0.5 ml IM"), ["Tetanus toxoid"]);
  // A dosing abbreviation after the name is enough, so the row is read back and allergy-checked.
  assert.deepEqual(generic("Mox BD 5 days"), ["Amoxicillin"]);
  assert.deepEqual(generic("Pan OD before breakfast"), ["Pantoprazole"]);
  assert.deepEqual(flagKinds("Mox BD 5 days", ["penicillin"]), ["allergy:drug", "missing_field:dose"]);
  // Longer brands need no context.
  assert.deepEqual(generic("Dolo daily"), ["Paracetamol"]);
  const r = only("Pan 40 subah 5 din");
  assert.equal(r.generic, "Pantoprazole");
  assert.equal(r.brand, "Pan");
});

// The sample consultation must parse exactly as before (shared/demo/script.ts DEMO.plan, allergyTry, fix).
test("demo: plan, allergy try and fix parse as before", () => {
  const plan = parsePlan(
    "Paracetamol 650 one tablet twice daily after food for 5 days. Cetirizine 10 at night. Get CBC and throat swab. Give injection diclofenac 75 IM stat. Warm saline gargles, plenty of fluids. Review after 5 days, earlier if fever persists.",
  );
  assert.deepEqual(plan.rx.map(view), [
    {
      generic: "Paracetamol",
      strength: "650 mg",
      dose: "1 tablet",
      frequency: "BD",
      pattern: "1-0-1",
      timing: "after_food",
      duration: [5, "days"],
    },
    {
      generic: "Cetirizine",
      strength: "10 mg",
      dose: null,
      frequency: "HS",
      pattern: "0-0-1",
      timing: "bedtime",
      duration: null,
    },
  ]);
  assert.deepEqual(view(only("Amoxicillin 500 one capsule three times a day for 5 days.")), {
    generic: "Amoxicillin",
    strength: "500 mg",
    dose: "1 capsule",
    frequency: "TDS",
    pattern: "1-1-1",
    timing: null,
    duration: [5, "days"],
  });
  assert.deepEqual(view(only("Cetirizine 10 one tablet at night for 5 days.")), {
    generic: "Cetirizine",
    strength: "10 mg",
    dose: "1 tablet",
    frequency: "HS",
    pattern: "0-0-1",
    timing: "bedtime",
    duration: [5, "days"],
  });
});
