import { test } from "node:test";
import assert from "node:assert/strict";
import { chunksFor } from "./chunks.ts";
import { demoRecord } from "./demo-record.ts";
import { queryTerms, retrieve, stem, words } from "./retrieve.ts";

const chunks = chunksFor(demoRecord("2026-12-11"));
const ids = (q: string, k?: number) => retrieve(q, chunks, k).map((r) => r.chunk.id);

const GASTRITIS = "v:v-meenakshi-1:dx:m1-dx-gastritis";
const STOP_DICLOFENAC = "v:v-meenakshi-1:adv:m1-advice-diclofenac";

test("retrieve: 'any GI bleed history?' finds the gastritis and the stopped diclofenac, best first", () => {
  const top = ids("any GI bleed history?");
  assert.equal(top[0], GASTRITIS);
  assert.ok(top.includes(STOP_DICLOFENAC));
  assert.ok(top.length <= 6);
  const scores = retrieve("any GI bleed history?", chunks).map((r) => r.score);
  assert.deepEqual(
    scores,
    [...scores].sort((a, b) => b - a),
  );
});

test("retrieve: Tamil, Hindi and romanised questions find the same passages", () => {
  assert.equal(ids("வயிற்றில் ரத்தம் வந்ததா?")[0], GASTRITIS);
  assert.equal(ids("क्या पेट में जलन थी?")[0], GASTRITIS);
  assert.equal(ids("kya ghutne ki surgery ki baat hui?")[0], "v:v-meenakshi-3:ref");
});

test("retrieve: a brand finds its generic, a class finds its members", () => {
  const voveran = ids("Voveran?");
  assert.equal(voveran[0], STOP_DICLOFENAC);
  assert.ok(queryTerms("Voveran?").some((t) => t.term === "diclofenac" && t.weight === 1));

  const painkiller = ids("Was she on any painkiller?");
  assert.ok(painkiller.includes("v:v-meenakshi-3:rx:m3-rx-paracetamol"));
  assert.ok(painkiller.includes(STOP_DICLOFENAC));
});

test("retrieve: her allergies come from the file chunk; vitals from the visit", () => {
  assert.equal(ids("allergies")[0], "v:v-meenakshi-3:file");
  assert.equal(ids("what was her BP")[0], "v:v-meenakshi-2:vitals");
  assert.ok(ids("x-ray result").includes("v:v-meenakshi-3:findings"));
});

test("retrieve: nothing when the record doesn't speak to the question", () => {
  assert.deepEqual(ids("is she on a blood thinner?"), []);
  assert.deepEqual(ids(""), []);
  assert.deepEqual(ids("the and of?"), []);
  assert.deepEqual(retrieve("knee", []), []);
  assert.equal(ids("knee", 2).length, 2);
});

test("retrieve: the stemmer and the word splitter", () => {
  assert.equal(stem("bleeding"), "bleed");
  assert.equal(stem("bleed"), "bleed");
  assert.equal(stem("stopped"), "stop");
  assert.equal(stem("allergies"), "allergy");
  assert.equal(stem("knees"), "knee");
  assert.equal(stem("gastritis"), "gastritis");
  assert.equal(stem("swelling"), "swell");
  assert.deepEqual(words("Any X-rays of her knees?"), ["xray", "knee"]);
  assert.deepEqual(words("வயிற்றில் ரத்தம்"), ["வயிற்றில்", "ரத்தம்"]);
});

test("'blood thinner' asks about anticoagulants, never about bleeding or blood tests", () => {
  for (const q of [
    "is she on a blood thinner?",
    "any blood-thinning tablets?",
    "khoon patla karne ki dawai?",
  ]) {
    const terms = queryTerms(q);
    assert.ok(!terms.some((t) => t.term === "blood"), q);
    assert.ok(
      terms.some((t) => t.term === "apixaban"),
      q,
    );
  }
  assert.ok(
    queryTerms("any blood in the stool?").some((t) => t.term === "blood"),
    "plain 'blood' still counts",
  );
});

test("'blood' as the sample is not bleeding: a bleed question never finds 'Blood urea' or 'blood sugar'", () => {
  assert.deepEqual(words("Blood urea: 28 mg/dL"), ["urea", "28", "mg", "dl"]);
  assert.deepEqual(words("Fasting blood sugar 132"), ["fast", "sugar", "132"]);
  assert.ok(words("blood in the stool").includes("blood"), "blood in the stool is still blood");
  const urea = {
    ...chunks[0]!,
    id: "x:urea",
    kind: "item_text" as const,
    text: "Blood urea: 28 mg/dL (15 - 40)",
  };
  const hits = retrieve("any GI bleed history?", [...chunks, urea]).map((r) => r.chunk.id);
  assert.ok(hits.length > 0 && !hits.includes("x:urea"), hits.join(", "));
});
