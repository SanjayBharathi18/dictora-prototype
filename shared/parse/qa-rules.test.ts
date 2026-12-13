import { test } from "node:test";
import assert from "node:assert/strict";
import { rulesQa } from "./qa-rules.ts";
import { ground } from "../../server/ai/stage-runner.ts";

const turns = (qa: ReturnType<typeof rulesQa>) =>
  qa.turns.map((t) => [t.speaker, t.original, t.label ?? null]);

test("a father, his 6-year-old and the doctor in untagged lines: three roles, the father's label", () => {
  const qa = rulesQa(
    [
      "unknown (en-IN): how many days fever three days",
      "unknown (en-IN): my son is not eating since morning",
      "unknown (en-IN): my throat is paining",
      "unknown (en-IN): give him this syrup twice daily",
    ].join("\n"),
    { patientAgeYears: 6 },
  );
  assert.deepEqual(turns(qa), [
    ["doctor", "how many days fever", null],
    ["patient", "three days", null],
    ["companion", "my son is not eating since morning", "Parent"],
    ["patient", "my throat is paining", null],
    ["doctor", "give him this syrup twice daily", null],
  ]);
  assert.deepEqual(
    qa.items.map((i) => [i.question, i.answer, i.speakerInferred]),
    [
      ["how many days fever", "three days my son is not eating since morning my throat is paining", true],
      // The doctor's last words, unanswered: an open item, as for a tagged doctor line.
      ["give him this syrup twice daily", "—", true],
    ],
  );
});

test("a companion's relation, once said, carries to her later lines; her answers are the history", () => {
  const qa = rulesQa(
    [
      "unknown (en-IN): my son has fever since two days",
      "unknown (en-IN): any vomiting?",
      "unknown (en-IN): he vomited twice yesterday",
    ].join("\n"),
  );
  assert.deepEqual(turns(qa), [
    ["companion", "my son has fever since two days", "Parent"],
    ["doctor", "any vomiting?", null],
    ["companion", "he vomited twice yesterday", "Parent"],
  ]);
  assert.equal(qa.chiefComplaint, "Fever since two days");
  assert.deepEqual(
    qa.items.map((i) => [i.question, i.answer]),
    [
      ["(patient said)", "my son has fever since two days"],
      ["any vomiting?", "he vomited twice yesterday"],
    ],
  );
});

test("explicit tags win and are never re-split; a companion[Father] tag names later guessed lines", () => {
  const qa = rulesQa(
    [
      "doctor (en-IN): how many days fever three days",
      "companion[Father] (ta-IN): moonu naala kaichal",
      "unknown (ta-IN): avalukku saapadu venaam nu solra",
      "patient (ta-IN): enakku thondai vali",
    ].join("\n"),
    { patientAgeYears: 6 },
  );
  assert.deepEqual(turns(qa), [
    ["doctor", "how many days fever three days", null],
    ["companion", "moonu naala kaichal", "Father"],
    ["companion", "avalukku saapadu venaam nu solra", "Father"],
    ["patient", "enakku thondai vali", null],
  ]);
  assert.equal(qa.items[0]!.speakerInferred, true);
  assert.equal(rulesQa("doctor (en-IN): any fever\npatient (en-IN): no").items[0]!.speakerInferred, false);
});

test("a two-voice Hinglish line becomes a question and its answer, and both stay grounded", () => {
  const transcript =
    "unknown (hi-IN): kitne din se bukhar hai teen din se\nunknown (hi-IN): meri beti ko ulti bhi ho rahi hai";
  const qa = rulesQa(transcript, { patientAgeYears: 4 });
  assert.deepEqual(turns(qa), [
    ["doctor", "kitne din se bukhar hai", null],
    ["patient", "teen din se", null],
    ["companion", "meri beti ko ulti bhi ho rahi hai", "Parent"],
  ]);
  assert.deepEqual(
    qa.items.map((i) => [i.question, i.answer]),
    [["kitne din se bukhar hai", "teen din se meri beti ko ulti bhi ho rahi hai"]],
  );
  const warnings: string[] = [];
  assert.deepEqual(ground("qa", qa, transcript, warnings), qa);
  assert.deepEqual(warnings, []);
});

test("'Dictora' commands are dropped, a whole line or the end of one", () => {
  const qa = rulesQa("unknown (en-IN): Dictora next\nunknown (en-IN): any fever? no. Dictora next");
  assert.deepEqual(turns(qa), [
    ["doctor", "any fever?", null],
    ["patient", "no.", null],
  ]);
});

test("a wife for her husband in Devanagari, with the doctor's instruction after", () => {
  const qa = rulesQa(
    [
      "unknown (hi-IN): मेरे पति को सीने में दर्द है",
      "unknown (hi-IN): ईसीजी करवाइए और यह दवा दिन में दो बार लीजिए",
    ].join("\n"),
  );
  assert.deepEqual(turns(qa), [
    ["companion", "मेरे पति को सीने में दर्द है", "Wife"],
    ["doctor", "ईसीजी करवाइए और यह दवा दिन में दो बार लीजिए", null],
  ]);
  assert.equal(qa.chiefComplaint, "मेरे पति को सीने में दर्द है");
});

test("the patient's 'karunga' and 'aaunga' answer the doctor's advice in one item, as before", () => {
  const qa = rulesQa(
    [
      "doctor (hi-IN): roz subah aadha ghanta walk kijiye",
      "unknown (hi-IN): theek hai main kal se walk karunga",
      "unknown (hi-IN): ek hafte baad dikhane aaunga",
    ].join("\n"),
  );
  assert.deepEqual(
    qa.items.map((i) => [i.question, i.answer]),
    [
      [
        "roz subah aadha ghanta walk kijiye",
        "theek hai main kal se walk karunga ek hafte baad dikhane aaunga",
      ],
    ],
  );
});

test("the doctor's 'खांसी है कब से' stays one question, and 'खांसी है' is not the chief complaint", () => {
  const qa = rulesQa("unknown (hi-IN): खांसी है कब से\nunknown (hi-IN): दो दिन से");
  assert.deepEqual(turns(qa), [
    ["doctor", "खांसी है कब से", null],
    ["patient", "दो दिन से", null],
  ]);
  assert.deepEqual(
    qa.items.map((i) => [i.question, i.answer]),
    [["खांसी है कब से", "दो दिन से"]],
  );
  assert.equal(qa.chiefComplaint, null);
});
