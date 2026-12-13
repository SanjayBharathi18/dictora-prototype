import { test } from "node:test";
import assert from "node:assert/strict";
import { schedule, type ShareRx } from "./schedule.ts";

const row = (r: Partial<ShareRx> & { name: string }): ShareRx => ({
  strength: null,
  pattern: null,
  timing: null,
  durationValue: null,
  durationUnit: null,
  dose: "1 tablet",
  frequency: null,
  ...r,
});

const RX: ShareRx[] = [
  row({ name: "APIXABAN", strength: "2.5 mg", pattern: "1-0-1", durationValue: 14, durationUnit: "days" }),
  row({ name: "PARACETAMOL", strength: "650 mg", pattern: "1-1-1", timing: "after_food" }),
  row({ name: "TRAMADOL", strength: "50 mg", frequency: "SOS" }),
  row({ name: "CETIRIZINE", strength: "10 mg", pattern: "0-0-1", timing: "bedtime" }),
];

test("take-home schedule: by clock time, then when needed", () => {
  const s = schedule(RX, "en-IN");
  assert.deepEqual(
    s.map((x) => [x.key, x.time, x.label]),
    [
      ["08:00", "08:00", "morning"],
      ["14:00", "14:00", "afternoon"],
      ["20:00", "20:00", "night"],
      ["21:00", "21:00", "at bedtime"],
      ["sos", null, "only when needed"],
    ],
  );
  assert.deepEqual(
    s[0]!.items.map((i) => i.name),
    ["APIXABAN 2.5 mg", "PARACETAMOL 650 mg"],
  );
  assert.deepEqual(s[0]!.items[0], { name: "APIXABAN 2.5 mg", how: "1 tablet", duration: "for 14 days" });
  assert.equal(s[0]!.items[1]!.how, "1 tablet, after food");
  // At bedtime is the slot itself, so it is not said twice.
  assert.equal(s[3]!.items[0]!.how, "1 tablet");
});

test("take-home schedule: what Play says, without the units", () => {
  const s = schedule(RX, "en-IN");
  assert.equal(
    s[0]!.say,
    "The morning dose at 8 o'clock: APIXABAN 2.5 — 1 tablet. PARACETAMOL 650 — 1 tablet, after food.",
  );
  assert.equal(s[4]!.say, "only when needed: TRAMADOL 50 — 1 tablet.");
});

test("take-home schedule: in her language, names as the doctor wrote them", () => {
  const s = schedule(RX, "ta-IN");
  assert.equal(s[0]!.label, "காலை");
  assert.equal(s[0]!.items[0]!.how, "1 மாத்திரை");
  assert.equal(s[0]!.items[0]!.name, "APIXABAN 2.5 mg");
  assert.match(s[0]!.say, /^காலை 8 மணி மருந்து: APIXABAN 2\.5 — 1 மாத்திரை\./);
  // Hindi ends a line with its own full stop.
  assert.match(schedule(RX, "hi-IN")[0]!.say, /APIXABAN 2\.5 — 1 गोली।/);
});

test("take-home schedule: rows with no fixed time keep their own group", () => {
  const s = schedule(
    [
      row({ name: "DICLOFENAC", strength: "75 mg", dose: null, frequency: "STAT" }),
      row({ name: "VITAMIN B12", dose: null, frequency: "WEEKLY" }),
    ],
    "en-IN",
  );
  assert.deepEqual(
    s.map((x) => [x.key, x.label]),
    [
      ["stat", "once, now"],
      ["other", "From the doctor's prescription"],
    ],
  );
  assert.equal(s[0]!.items[0]!.how, "");
  assert.equal(s[0]!.say, "once, now: DICLOFENAC 75.");
  assert.deepEqual(schedule([], "en-IN"), []);
});
