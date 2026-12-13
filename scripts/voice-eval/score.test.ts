import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addCounts,
  align,
  heardTurns,
  percentile,
  rates,
  relation,
  scoreScenario,
  tokenF1,
  tokens,
  Truth,
  type ChunkResult,
  type HeardTurn,
} from "./score.ts";

/** Three scripted turns: chunk 0 holds the doctor and the patient, chunk 1 the father, split over chunks 1–2. */
const truth: Truth = Truth.parse({
  id: "t-demo",
  title: "demo",
  kind: "conversation",
  patient: { age: 6, sex: "F", language: "ta-IN" },
  durationMs: 20_000,
  turns: [
    {
      index: 0,
      role: "doctor",
      label: null,
      lang: "ta-IN",
      text: "…",
      english: "How high was the fever?",
      startMs: 0,
      endMs: 2000,
    },
    {
      index: 1,
      role: "patient",
      label: null,
      lang: "ta-IN",
      text: "…",
      english: "My throat hurts.",
      startMs: 2500,
      endMs: 4000,
    },
    {
      index: 2,
      role: "companion",
      label: "Father",
      lang: "ta-IN",
      text: "…",
      english: "She has had fever for two days and keeps coughing all night.",
      startMs: 5000,
      endMs: 12000,
    },
  ],
  chunks: [
    {
      index: 0,
      file: "chunk-01.wav",
      startMs: 0,
      endMs: 4500,
      lang: "ta-IN",
      withVisit: true,
      turns: [
        { index: 0, overlapMs: 2000, ofTurn: 1, ofChunk: 0.44 },
        { index: 1, overlapMs: 1500, ofTurn: 1, ofChunk: 0.33 },
      ],
    },
    {
      index: 1,
      file: "chunk-02.wav",
      startMs: 4500,
      endMs: 9000,
      lang: "ta-IN",
      withVisit: true,
      turns: [{ index: 2, overlapMs: 4000, ofTurn: 0.57, ofChunk: 0.89 }],
    },
    {
      index: 2,
      file: "chunk-03.wav",
      startMs: 9000,
      endMs: 13000,
      lang: "ta-IN",
      withVisit: true,
      turns: [{ index: 2, overlapMs: 3000, ofTurn: 0.43, ofChunk: 0.75 }],
    },
  ],
});

const turn = (speaker: HeardTurn["speaker"], english: string, extra: Partial<HeardTurn> = {}): HeardTurn => ({
  speaker,
  label: null,
  lang: "ta-IN",
  text: english,
  english,
  ...extra,
});
const ok = (chunk: number, turns: HeardTurn[], ms = 1000): ChunkResult => ({
  chunk,
  ms,
  status: 200,
  code: null,
  turns,
  turnsGiven: true,
});

test("tokens: lower-case words, number words as digits, no articles, Indic words kept whole", () => {
  assert.deepEqual(tokens("Take THE paracetamol 650, five days."), [
    "take",
    "paracetamol",
    "650",
    "5",
    "days",
  ]);
  assert.deepEqual(tokens("தொண்டை வலிக்குது"), ["தொண்டை", "வலிக்குது"]);
});

test("tokenF1: same words 1, none shared 0, partial in between, both empty 1", () => {
  assert.equal(tokenF1("Yes, it hurts.", "yes it hurts"), 1);
  assert.equal(tokenF1("no fever", "chest pain"), 0);
  assert.equal(tokenF1("", ""), 1);
  assert.equal(tokenF1("", "fever"), 0);
  assert.equal(tokenF1("for 5 days", "for five days twice"), (2 * 3) / 7);
});

test("heardTurns: the reply's turns, a bad speaker read as unknown, English filled from the text", () => {
  const { turns, given } = heardTurns({
    text: "x",
    english: "x",
    lang: "ta-IN",
    turns: [
      {
        speaker: "companion",
        label: "Father",
        lang: "ta-IN",
        text: "ரெண்டு நாளா காய்ச்சல்",
        english: "Fever for two days",
      },
      { speaker: "nurse", label: null, lang: "", text: "Yes doctor", english: "" },
      { speaker: "doctor", label: null, lang: "en-IN", text: "", english: "" },
    ],
  });
  assert.equal(given, true);
  assert.deepEqual(turns, [
    {
      speaker: "companion",
      label: "Father",
      lang: "ta-IN",
      text: "ரெண்டு நாளா காய்ச்சல்",
      english: "Fever for two days",
    },
    { speaker: "unknown", label: null, lang: "ta-IN", text: "Yes doctor", english: "Yes doctor" },
  ]);
});

test("heardTurns: a reply without turns is the whole chunk as one unknown turn; nothing heard is none", () => {
  assert.deepEqual(heardTurns({ text: "ஆமா", english: "Yes", lang: "ta-IN", engine: "speech" }), {
    turns: [{ speaker: "unknown", label: null, lang: "ta-IN", text: "ஆமா", english: "Yes" }],
    given: false,
  });
  assert.deepEqual(heardTurns({ text: "", english: "", lang: "ta-IN", turns: [] }), {
    turns: [],
    given: false,
  });
  assert.deepEqual(heardTurns(null), { turns: [], given: false });
});

test("align: by order and shared words; a split turn matches twice; only turns in the chunk", () => {
  const script = [
    "How high was the fever?",
    "My throat hurts.",
    "She has had fever for two days and keeps coughing.",
  ];
  const got = align(
    [
      { english: "How much fever was there?", candidates: [0, 1] },
      { english: "My throat is hurting", candidates: [0, 1] },
      { english: "She has fever since two days", candidates: [2] },
      { english: "and she keeps coughing", candidates: [2] },
      { english: "Completely unrelated words", candidates: [2] },
    ],
    script,
  );
  assert.deepEqual(
    got.map((g) => g.truth),
    [0, 1, 2, 2, null],
  );
  // The patient's words, heard in a chunk that does not hold her turn, match nothing.
  assert.deepEqual(
    align([{ english: "My throat hurts", candidates: [2] }], script).map((g) => g.truth),
    [null],
  );
  // Order holds: heard in the wrong order, only one of the two can match (the other would go backwards).
  const swapped = align(
    [
      { english: "my throat hurts", candidates: [0, 1] },
      { english: "how high was the fever", candidates: [0, 1] },
    ],
    script,
  ).map((g) => g.truth);
  assert.equal(swapped.filter((t) => t !== null).length, 1);
});

test("align: a question inside the answer's words still goes to the question, the answer to the answer", () => {
  const script = [
    "Do you have a cough? Is there phlegm?",
    "Yes, only a dry cough, no phlegm. My throat hurts a little.",
  ];
  const heard = [
    { english: "Do you have a cough? Is there phlegm?", candidates: [0, 1] },
    { english: "Yes, only a dry cough, no phlegm. My throat hurts a little.", candidates: [0, 1] },
  ];
  assert.deepEqual(
    align(heard, script).map((g) => g.truth),
    [0, 1],
  );
  // Heard as one turn (the voices not told apart): it is the answer's, and the question is missed.
  assert.deepEqual(
    align([{ english: `${script[0]} ${script[1]}`, candidates: [0, 1] }], script).map((g) => g.truth),
    [1],
  );
});

test("relation: one word for a relation, so Dad, Appa and the patient's father agree", () => {
  assert.equal(relation("Dad"), "father");
  assert.equal(relation("Appa"), "father");
  assert.equal(relation("Patient's father"), "father");
  assert.equal(relation("Grandmother"), "grandmother");
  assert.notEqual(relation("Grandmother"), relation("Mother"));
  assert.equal(relation("Neighbour!"), "neighbour");
  assert.equal(relation(null), "");
});

test("scoreScenario: everything heard right scores 1 throughout", () => {
  const { counts, links } = scoreScenario(truth, [
    ok(0, [turn("doctor", "How high was the fever?"), turn("patient", "My throat hurts.")], 900),
    ok(1, [turn("companion", "She has had fever for two days", { label: "Dad" })], 1500),
    ok(2, [turn("companion", "and keeps coughing all night.", { label: "Father" })], 2100),
  ]);
  const r = rates(counts);
  assert.deepEqual(
    links.map((l) => l.truth),
    [0, 1, 2, 2],
  );
  assert.equal(r.turnRecall, 1);
  assert.equal(r.roleAccuracy, 1);
  assert.equal(r.companionRecall, 1);
  assert.equal(r.labelMatch, 1);
  assert.equal(r.langAccuracy, 1);
  assert.equal(r.meaningF1, 1);
  assert.equal(r.bagF1, 1);
  assert.equal(r.unknownShare, 0);
  assert.deepEqual(counts.rolesHeard, ["companion", "doctor", "patient"]);
  assert.deepEqual(r.latencyMs, { p50: 1500, p95: 2100, max: 2100 });
});

test("scoreScenario: wrong roles, a merged chunk, a wrong language and a missing label count against", () => {
  const { counts } = scoreScenario(truth, [
    // Doctor and patient heard as one doctor turn: the patient's turn is missed.
    ok(0, [turn("doctor", "How high was the fever? My throat hurts.")]),
    ok(1, [turn("patient", "She has had fever for two days", { lang: "en-IN" })]),
    ok(2, [turn("companion", "and keeps coughing all night.", { label: null })]),
  ]);
  const r = rates(counts);
  assert.equal(counts.matchedTurns, 2);
  assert.equal(r.turnRecall, 2 / 3);
  assert.equal(r.roleAccuracy, 2 / 3); // doctor right, patient (for the father) wrong, companion right
  assert.equal(r.langAccuracy, 2 / 3);
  assert.equal(r.companionRecall, 1);
  assert.equal(r.labelMatch, 0);
  assert.ok(r.meaningF1! < 1 && r.meaningF1! > 0.5);
  assert.deepEqual(counts.rolesHeard, ["companion", "doctor", "patient"]);
});

test("scoreScenario: a server without speech (503 on every chunk) scores nothing and counts the errors", () => {
  const failed = truth.chunks.map((c): ChunkResult => ({
    chunk: c.index,
    ms: 4,
    status: 503,
    code: "503 speech_unavailable",
    turns: [],
    turnsGiven: false,
  }));
  const { counts } = scoreScenario(truth, failed);
  const r = rates(counts);
  assert.deepEqual(counts.errors, { "503 speech_unavailable": 3 });
  assert.equal(counts.ok, 0);
  assert.equal(r.turnRecall, 0);
  assert.equal(r.roleAccuracy, null);
  assert.equal(r.companionRecall, 0);
  assert.equal(r.labelMatch, null);
  assert.equal(r.meaningF1, null);
  assert.equal(r.bagF1, 0);
  assert.deepEqual(counts.rolesHeard, []);
});

test("addCounts: scenarios add up, latencies pool, errors merge", () => {
  const a = scoreScenario(truth, [ok(0, [turn("doctor", "How high was the fever?")], 100)]).counts;
  const b = scoreScenario(truth, [
    { chunk: 0, ms: 300, status: 429, code: "429 speech_busy", turns: [], turnsGiven: false },
    { chunk: 1, ms: 200, status: 0, code: "timeout", turns: [], turnsGiven: false },
  ]).counts;
  const all = addCounts([a, b]);
  assert.equal(all.truthTurns, 6);
  assert.equal(all.posted, 3);
  assert.equal(all.ok, 1);
  assert.deepEqual(all.errors, { "429 speech_busy": 1, timeout: 1 });
  assert.deepEqual(all.latencies, [100, 300, 200]);
  assert.equal(rates(all).turnRecall, 1 / 6);
});

test("percentile: nearest rank, 0 for none", () => {
  assert.equal(percentile([], 0.5), 0);
  assert.equal(percentile([5, 1, 3], 0.5), 3);
  assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.95), 10);
});
