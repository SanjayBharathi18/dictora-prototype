import { test } from "node:test";
import assert from "node:assert/strict";
import type { Override, RxItem } from "../schemas/note.ts";
import { counterRow, dispenseQuantity, whenInDay } from "./dispense.ts";

/** The pharmacy counter's table (structured fields only; "—" where a value cannot be known). */

const asDirected = (field: string): Override => ({
  kind: "missing_field",
  field,
  reason: "As directed: continue as before",
  value: null,
});

function rx(over: Partial<RxItem>): RxItem {
  return {
    id: "r1",
    sourceText: "said",
    provenance: "doctor",
    flags: [],
    drugSpoken: "Metformin",
    generic: "Metformin",
    brand: null,
    formularyId: "metformin",
    form: "tablet",
    strength: "500 mg",
    dose: "1 tablet",
    frequency: "BD",
    pattern: "1-0-1",
    timing: "after_food",
    route: "oral",
    durationValue: 5,
    durationUnit: "days",
    instructions: null,
    readBack: "confirmed",
    overrides: [],
    ...over,
  };
}

test("1-0-1 for 5 days is 10 tablets, taken morning and night after food", () => {
  assert.deepEqual(counterRow(rx({})), {
    quantity: "10 tablets",
    dose: "1 tablet",
    food: "After food",
    when: "Morning, night",
    pattern: "1-0-1",
    duration: "5 days",
  });
});

test("the knee discharge, as the counter fills it", () => {
  // shared/demo/knee-journey.ts: apixaban 1-0-1 for 14 days, paracetamol 1-1-1 for 10 days, calcium 0-1-0 for 30.
  assert.equal(dispenseQuantity(rx({ pattern: "1-0-1", durationValue: 14 })), "28 tablets");
  assert.equal(dispenseQuantity(rx({ frequency: "TDS", pattern: "1-1-1", durationValue: 10 })), "30 tablets");
  assert.equal(dispenseQuantity(rx({ frequency: "OD", pattern: "0-1-0", durationValue: 30 })), "30 tablets");
  assert.equal(whenInDay(rx({ frequency: "OD", pattern: "0-1-0", timing: null })), "Afternoon");
  assert.equal(whenInDay(rx({ frequency: "TDS", pattern: "1-1-1" })), "Morning, afternoon, night");
});

test("weeks and months count as 7 and 30 days; a frequency with no pattern counts too", () => {
  assert.equal(
    dispenseQuantity(rx({ frequency: "OD", pattern: "1-0-0", durationValue: 3, durationUnit: "months" })),
    "90 tablets",
  );
  assert.equal(
    dispenseQuantity(
      rx({ dose: "1 capsule", form: "capsule", pattern: null, durationValue: 1, durationUnit: "weeks" }),
    ),
    "14 capsules",
  );
  assert.equal(dispenseQuantity(rx({ frequency: "Q8H", pattern: null })), "15 tablets");
  assert.equal(dispenseQuantity(rx({ frequency: "OD", pattern: null, durationValue: 1 })), "1 tablet");
  assert.equal(whenInDay(rx({ frequency: "BD", pattern: null })), "Twice a day");
});

test("half tablets: ½-0-½ with ½ tablet is one a day; a half a day for 5 days is 2½ tablets", () => {
  assert.equal(dispenseQuantity(rx({ dose: "½ tablet", pattern: "½-0-½" })), "5 tablets");
  assert.equal(dispenseQuantity(rx({ dose: "½ tablet", frequency: "OD", pattern: "1-0-0" })), "2½ tablets");
  assert.equal(
    dispenseQuantity(rx({ dose: "½ tablet", frequency: "OD", pattern: "1-0-0", durationValue: 1 })),
    "½ tablet",
  );
  assert.equal(whenInDay(rx({ dose: "½ tablet", pattern: "½-0-½" })), "Morning, night");
});

test("two tablets twice a day (the pattern says when, the dose how many) is 4 a day", () => {
  assert.equal(dispenseQuantity(rx({ dose: "2 tablet" })), "20 tablets");
  assert.equal(dispenseQuantity(rx({ dose: "2 tablets", pattern: "2-0-2" })), "20 tablets");
});

test("a pattern that disagrees with the dose leaves the quantity unknown", () => {
  assert.equal(dispenseQuantity(rx({ pattern: "2-0-2" })), null, "2-0-2 with 1 tablet");
  assert.equal(dispenseQuantity(rx({ pattern: "1-0-2" })), null, "1 in the morning, 2 at night");
  assert.equal(dispenseQuantity(rx({ dose: "½ tablet", pattern: "1-0-1" })), "5 tablets");
  assert.equal(dispenseQuantity(rx({ dose: "1 tablet", pattern: "½-0-½" })), null);
  assert.equal(whenInDay(rx({ pattern: "1-0-2" })), "Morning 1, night 2");
  assert.equal(whenInDay(rx({ pattern: "½-0-1" })), "Morning ½, night 1");
});

test("when needed, no duration or an uncountable dose: no quantity", () => {
  const sos = rx({ frequency: "SOS", pattern: null, durationValue: null, durationUnit: null });
  assert.deepEqual(counterRow(sos), {
    quantity: null,
    dose: "1 tablet",
    food: "After food",
    when: "When needed",
    pattern: null,
    duration: null,
  });
  assert.equal(dispenseQuantity(rx({ frequency: "SOS", pattern: "1-0-1" })), null);
  assert.equal(dispenseQuantity(rx({ durationValue: null, durationUnit: null })), null);
  assert.equal(dispenseQuantity(rx({ durationValue: 5, durationUnit: null })), null);
  assert.equal(dispenseQuantity(rx({ dose: "1 tsp", form: "syrup" })), null, "a teaspoon is not converted");
  assert.equal(dispenseQuantity(rx({ dose: "2 puffs", form: "inhaler" })), null);
  assert.equal(dispenseQuantity(rx({ dose: "2 drops", form: "drops" })), null);
  assert.equal(dispenseQuantity(rx({ dose: null })), null);
  assert.equal(dispenseQuantity(rx({ frequency: "OTHER", pattern: null })), null);
  assert.equal(whenInDay(rx({ frequency: "OTHER", pattern: null })), null, "never the free text");
});

test("a syrup in ml is counted in ml", () => {
  assert.equal(
    dispenseQuantity(rx({ form: "syrup", dose: "5 ml", frequency: "TDS", pattern: "1-1-1" })),
    "75 ml",
  );
  assert.equal(
    dispenseQuantity(rx({ form: "syrup", dose: "2.5 ml", frequency: "TDS", pattern: "1-1-1" })),
    "37.5 ml",
  );
});

test("STAT is the dose once; weekly counts only a course in weeks", () => {
  const stat = rx({ frequency: "STAT", pattern: null, durationValue: null, durationUnit: null });
  assert.equal(dispenseQuantity(stat), "1 tablet");
  assert.equal(whenInDay(stat), "Now, once");
  assert.equal(
    dispenseQuantity(rx({ frequency: "WEEKLY", pattern: null, durationValue: 4, durationUnit: "weeks" })),
    "4 tablets",
  );
  assert.equal(
    dispenseQuantity(rx({ frequency: "WEEKLY", pattern: null, durationValue: 1, durationUnit: "months" })),
    null,
  );
  assert.equal(whenInDay(rx({ frequency: "WEEKLY", pattern: null })), "Once a week");
});

test("fields the doctor accepted as missing read 'as directed', with no quantity", () => {
  const row = counterRow(
    rx({
      dose: null,
      durationValue: null,
      durationUnit: null,
      overrides: [asDirected("dose"), asDirected("duration")],
    }),
  );
  assert.equal(row.dose, "as directed");
  assert.equal(row.duration, "as directed");
  assert.equal(row.quantity, null);
});

test("bedtime is a time of day, not food; empty stomach and before food are food", () => {
  const hs = counterRow(rx({ frequency: "HS", pattern: "0-0-1", timing: "bedtime" }));
  assert.equal(hs.when, "Bedtime");
  assert.equal(hs.food, null);
  assert.equal(hs.quantity, "5 tablets");
  assert.equal(whenInDay(rx({ frequency: "HS", pattern: null, timing: "bedtime" })), "Bedtime");
  assert.equal(whenInDay(rx({ frequency: "OD", pattern: null, timing: "bedtime" })), "Bedtime");
  assert.equal(whenInDay(rx({ timing: "bedtime" })), "Morning, bedtime");
  assert.equal(counterRow(rx({ timing: "empty_stomach" })).food, "Empty stomach");
  assert.equal(counterRow(rx({ timing: "before_food" })).food, "Before food");
  assert.equal(counterRow(rx({ timing: null })).food, null);
  assert.equal(whenInDay(rx({ frequency: "QID", pattern: "1-1-1-1" })), "Morning, noon, evening, night");
});

test("each row says its duration or 'as directed', and when needed once", () => {
  // The knee discharge rows, as the counter's table shows them.
  const apixaban = counterRow(rx({ frequency: "BD", pattern: "1-0-1", timing: null, durationValue: 14 }));
  assert.deepEqual(
    [apixaban.dose, apixaban.when, apixaban.duration],
    ["1 tablet", "Morning, night", "14 days"],
  );
  const tramadol = counterRow(
    rx({ frequency: "SOS", pattern: null, timing: null, durationValue: null, durationUnit: null }),
  );
  assert.equal(tramadol.when, "When needed", "not 'SOS, When needed'");
  assert.equal(tramadol.duration, null);
  const amlodipine = counterRow(
    rx({
      frequency: "OD",
      pattern: "1-0-0",
      timing: null,
      durationValue: null,
      durationUnit: null,
      overrides: [asDirected("duration")],
    }),
  );
  assert.deepEqual(
    [amlodipine.when, amlodipine.duration, amlodipine.quantity],
    ["Morning", "as directed", null],
  );
  const metformin = counterRow(
    rx({ durationValue: null, durationUnit: null, overrides: [asDirected("duration")] }),
  );
  assert.deepEqual(
    [metformin.dose, metformin.food, metformin.when, metformin.duration],
    ["1 tablet", "After food", "Morning, night", "as directed"],
  );
  assert.equal(counterRow(rx({ dose: null, overrides: [asDirected("dose")] })).dose, "as directed");
  const stat = counterRow(
    rx({
      dose: null,
      frequency: "STAT",
      pattern: null,
      timing: null,
      durationValue: null,
      durationUnit: null,
    }),
  );
  assert.deepEqual([stat.dose, stat.when, stat.duration], [null, "Now, once", null]);
});
