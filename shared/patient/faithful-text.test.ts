import { test } from "node:test";
import assert from "node:assert/strict";
import { rxInstructionLine } from "../i18n/instructions.ts";
import { checkTranslation, pseudoNote } from "./faithful-text.ts";
import { TEST_APIXABAN } from "./record-fixture.ts";

const EN = rxInstructionLine(TEST_APIXABAN, "en-IN");
const TA = rxInstructionLine(TEST_APIXABAN, "ta-IN");
const rx = [TEST_APIXABAN];

test("CH-12.T4 a translation that keeps the medicine, its numbers and its times passes", () => {
  assert.equal(EN, "APIXABAN 2.5 — 1 tablet, morning and night, for 14 days.");
  assert.deepEqual(checkTranslation({ english: EN, translated: TA, lang: "ta-IN", rx }), {
    ok: true,
    problems: [],
  });
  const hi = rxInstructionLine(TEST_APIXABAN, "hi-IN");
  assert.ok(checkTranslation({ english: EN, translated: hi, lang: "hi-IN", rx }).ok);
});

test("CH-12.T4 a changed number, a dropped name or a dropped time of day fails", () => {
  const days = checkTranslation({ english: EN, translated: TA.replace("14", "10"), lang: "ta-IN", rx });
  assert.equal(days.ok, false);
  assert.ok(days.problems.includes("missing number 14"));
  assert.ok(days.problems.includes("unexpected number 10"));
  const name = checkTranslation({
    english: EN,
    translated: TA.replace("APIXABAN", "அபிக்சபான்"),
    lang: "ta-IN",
    rx,
  });
  assert.ok(name.problems.includes("missing drug APIXABAN"), "names stay in English letters");
  const night = checkTranslation({
    english: EN,
    translated: TA.replace(" மற்றும் இரவு", ""),
    lang: "ta-IN",
    rx,
  });
  assert.ok(night.problems.includes("missing night for APIXABAN"), night.problems.join());
});

test("CH-12.T4 free text (a doctor's reply): numbers and names kept, 'a tablet' may become a word", () => {
  const reply =
    "Do not take diclofenac. Take paracetamol 650 only if the pain is bad, not more than 3 a day.";
  const ok =
    "டைக்ளோஃபெனாக் வேண்டாம். வலி அதிகமாக இருந்தால் மட்டும் paracetamol 650 எடுங்கள்; diclofenac வேண்டாம். ஒரு நாளைக்கு 3-க்கு மேல் வேண்டாம்.";
  assert.deepEqual(checkTranslation({ english: reply, translated: ok, lang: "ta-IN" }).problems, []);
  const noDose = checkTranslation({ english: reply, translated: ok.replace("650 ", ""), lang: "ta-IN" });
  assert.ok(noDose.problems.includes("missing number 650"));
  const noName = checkTranslation({
    english: reply,
    translated: ok.replace(/diclofenac/g, "டைக்ளோஃபெனாக்"),
    lang: "ta-IN",
  });
  assert.ok(noName.problems.includes("missing drug diclofenac"));
  assert.ok(
    checkTranslation({
      english: "Take a tablet at night.",
      translated: "இரவு ஒரு மாத்திரை எடுங்கள்.",
      lang: "ta-IN",
    }).ok,
  );
  assert.ok(
    checkTranslation({ english: "Call 108 now.", translated: "இப்போதே 108-ஐ அழையுங்கள்.", lang: "ta-IN" }).ok,
  );
});

test("CH-12.T4 empty or far too short is not a translation", () => {
  assert.deepEqual(checkTranslation({ english: EN, translated: "  ", lang: "ta-IN", rx }).problems, [
    "empty",
  ]);
  const short = checkTranslation({
    english: "Your knee X-ray shows severe wear of the right knee joint, and the doctor referred you.",
    translated: "சரி",
    lang: "ta-IN",
  });
  assert.ok(short.problems.includes("length"));
});

test("CH-12.T4 an English text that already misses a time of day is judged against itself, not failed twice", () => {
  const en = "Take APIXABAN 2.5, 1 tablet twice a day, for 14 days.";
  const ta = "APIXABAN 2.5, 1 மாத்திரை ஒரு நாளைக்கு இரண்டு முறை, 14 நாட்கள் எடுங்கள்.";
  assert.ok(checkTranslation({ english: en, translated: ta, lang: "ta-IN", rx }).ok);
  assert.equal(pseudoNote(rx).plan.rx.length, 1);
  assert.equal(pseudoNote(rx).plan.followUp, null);
});
