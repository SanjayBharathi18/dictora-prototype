import { test } from "node:test";
import assert from "node:assert/strict";
import { doseLine, doseWhat } from "./dose-line.ts";

const dose = {
  dueAt: "2026-12-10T20:00:00+05:30",
  medicine: "Metformin",
  strength: "500 mg",
  dose: "1 tablet",
  timing: "after_food" as const,
};

test("doseLine: fixed phrases and instruction words, the medicine as written", () => {
  assert.equal(
    doseLine(dose, "en-IN"),
    "The night dose at 8 o'clock: Metformin 500 — 1 tablet, after food. Did you take it?",
  );
  assert.equal(
    doseLine(dose, "ta-IN"),
    "இரவு 8 மணி மருந்து: Metformin 500 — 1 மாத்திரை, சாப்பிட்ட பிறகு. மருந்து சாப்பிட்டீர்களா?",
  );
  assert.equal(
    doseLine(dose, "hi-IN"),
    "रात 8 बजे की दवा: Metformin 500 — 1 गोली, खाने के बाद। क्या आपने दवा ले ली?",
  );
});

test("doseWhat: morning and afternoon, and rows with less detail", () => {
  assert.equal(
    doseWhat(
      { ...dose, dueAt: "2026-12-10T08:00:00+05:30", medicine: "Amlodipine", strength: "5 mg", timing: null },
      "ta-IN",
    ),
    "காலை 8 மணி மருந்து: Amlodipine 5 — 1 மாத்திரை.",
    "BUG-148: a dash after the strength, as on the visit page; not “5, 1”, which reads as two numbers",
  );
  assert.equal(
    doseWhat(
      { ...dose, dueAt: "2026-12-10T14:00:00+05:30", strength: null, dose: null, timing: "any" },
      "en-IN",
    ),
    "The afternoon dose at 2 o'clock: Metformin.",
  );
  for (const lang of ["kn-IN", "te-IN", "bn-IN", "mr-IN"] as const) {
    const line = doseLine(dose, lang);
    assert.ok(line.includes("Metformin 500") && line.includes("8"), `${lang}: ${line}`);
    assert.doesNotMatch(line, /\{|\}|undefined/, lang);
  }
});
