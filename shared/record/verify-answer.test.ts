import { test } from "node:test";
import assert from "node:assert/strict";
import { chunksFor } from "./chunks.ts";
import { demoRecord } from "./demo-record.ts";
import { recordDrugNames } from "./open-loops.ts";
import { bracket, verifyAnswer, type DraftSentence } from "./verify-answer.ts";

const record = demoRecord("2026-12-11");
const all = chunksFor(record);
const chunk = (id: string) => all.find((c) => c.id === id)!;
const ADVICE = "v:v-meenakshi-1:adv:m1-advice-diclofenac";
const DX = "v:v-meenakshi-1:dx:m1-dx-gastritis";
const VITALS = "v:v-meenakshi-2:vitals";
const given = [chunk(ADVICE), chunk(DX), chunk(VITALS)];
const opts = { knownDrugs: recordDrugNames(record) };
const verify = (...sentences: DraftSentence[]) =>
  verifyAnswer({ unanswerable: false, sentences }, given, opts);

const stopped: DraftSentence = {
  text: "Diclofenac was stopped on 13 Aug 2026 because it caused stomach burning.",
  citations: [{ chunkId: ADVICE, quote: "Stop diclofenac: it caused the stomach burning" }],
};

test("verify: a grounded sentence is kept, with its source in a bracket", () => {
  const v = verify(stopped);
  assert.equal(v.sentences.length, 1);
  assert.deepEqual(v.dropped, []);
  assert.equal(
    v.answer,
    "Diclofenac was stopped on 13 Aug 2026 because it caused stomach burning [Dr Ananya Rao, 13 Aug 2026].",
  );
  assert.equal(v.citations.length, 1);
  const c = v.citations[0]!;
  assert.equal(c.chunkId, ADVICE);
  assert.equal(c.sourceKey, "doctor_confirmed");
  assert.equal(c.visitId, "v-meenakshi-1");
  assert.equal(c.itemId, null);
  assert.equal(c.quote, "Stop diclofenac: it caused the stomach burning");
});

test("verify: an unknown id, an ungrounded quote or no citation drops the sentence", () => {
  const v = verify(
    {
      text: "She had a GI bleed.",
      citations: [{ chunkId: "v:nope:dx:x", quote: "NSAID-related gastritis" }],
    },
    { text: "She had a GI bleed.", citations: [{ chunkId: DX, quote: "upper GI bleed in 2024" }] },
    { text: "The record has no GI bleed.", citations: [] },
  );
  assert.deepEqual(
    v.dropped.map((d) => d.why),
    ["uncited", "uncited", "uncited"],
  );
  assert.equal(v.answer, "");
  assert.deepEqual(v.citations, []);
});

test("verify: a number the cited passages don't hold drops the sentence", () => {
  const v = verify(
    {
      text: "Diclofenac 100 mg was stopped.",
      citations: [{ chunkId: ADVICE, quote: "Stop diclofenac: it caused the stomach burning" }],
    },
    { text: "Her BP was 150/90 mmHg.", citations: [{ chunkId: VITALS, quote: "BP 150/90 mmHg" }] },
  );
  assert.deepEqual(
    v.dropped.map((d) => d.why),
    ["number"],
  );
  assert.equal(v.sentences.length, 1);
  assert.match(v.answer, /^Her BP was 150\/90 mmHg \[Dr Ananya Rao, 12 Sep 2026\]\.$/);
});

test("verify: a drug the cited passages don't name drops the sentence", () => {
  const v = verify(
    {
      text: "Diclofenac was stopped and apixaban was started.",
      citations: [{ chunkId: ADVICE, quote: "Stop diclofenac: it caused the stomach burning" }],
    },
    {
      text: "Pantoprazole was given for the gastritis.",
      citations: [{ chunkId: DX, quote: "NSAID-related gastritis" }],
    },
    {
      text: "Metformin was stopped.",
      citations: [{ chunkId: ADVICE, quote: "Stop diclofenac: it caused the stomach burning" }],
    },
  );
  assert.deepEqual(
    v.dropped.map((d) => d.why),
    ["drug", "drug", "drug"],
  );
});

test("verify: the model's own brackets go, citations are listed once, unanswerable passes through", () => {
  const v = verify(
    { ...stopped, text: "Diclofenac was stopped for stomach burning [S1]" },
    {
      text: "The gastritis was noted as NSAID-related.",
      citations: [
        { chunkId: DX, quote: "NSAID-related gastritis" },
        { chunkId: ADVICE, quote: "Stop diclofenac: it caused the stomach burning" },
      ],
    },
  );
  assert.equal(v.sentences.length, 2);
  assert.match(v.answer, /^Diclofenac was stopped for stomach burning \[Dr Ananya Rao, 13 Aug 2026\]\. /);
  assert.ok(!v.answer.includes("[S1]"));
  assert.equal(v.citations.length, 2);
  assert.equal(verifyAnswer({ unanswerable: true, sentences: [] }, given).answer, "");
  assert.equal(
    bracket({ doctor: null, label: "Read by AI from your upload · not checked by a doctor", date: null }),
    "[Read by AI from your upload]",
  );
});
