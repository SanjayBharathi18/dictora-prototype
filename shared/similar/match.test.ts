import { test } from "node:test";
import assert from "node:assert/strict";
import { ShownCase, type ProgressPoint } from "../schemas/similar.ts";
import { maskPool, type OutcomeCase } from "./masking.ts";
import { matchCases, SHOW_MAX, THRESHOLD, walkedBy6w } from "./match.ts";
import { round5, similarity, type Features } from "./similarity.ts";

const her: Features = {
  ageBand: "70+",
  sex: "F",
  dxGroup: "M17",
  side: "right",
  kl: null,
  diabetes: true,
  hypertension: true,
  bmiBand: null,
  hba1cBand: null,
};

const at = (walking6w: ProgressPoint["walking"]): ProgressPoint[] => [
  { at: "2w", walking: "walker", pain: "moderate", stairs: "unable", daily: "needs_help" },
  { at: "6w", walking: walking6w, pain: "mild", stairs: "with_help", daily: "some_help" },
  { at: "3m", walking: "unaided", pain: "mild", stairs: "independent", daily: "independent" },
  { at: "1y", walking: "unaided", pain: "none", stairs: "independent", daily: "independent" },
];

let seq = 0;
function mk(over: Partial<OutcomeCase> = {}): OutcomeCase {
  seq += 1;
  return {
    id: `m${String(seq).padStart(4, "0")}`,
    hospitalId: "h-test",
    procedure: "tkr",
    dxGroup: "M17",
    ageBand: "70+",
    sex: "F",
    side: "right",
    kl: 4,
    diabetes: true,
    hypertension: true,
    bmiBand: "25-29.9",
    hba1cBand: "7-8.9",
    monthsSince: 14,
    progress: at("stick"),
    sensitive: false,
    consent: true,
    demo: true,
    ...over,
  };
}
const many = (n: number, over: Partial<OutcomeCase> = {}) => Array.from({ length: n }, () => mk(over));
const opts = { joint: "knee" } as const;

test("the threshold is 80% and at most 8 cases are shown", () => {
  assert.equal(THRESHOLD, 80);
  assert.equal(SHOW_MAX, 8);
});

test("walked with a stick or better by 6 weeks", () => {
  assert.equal(walkedBy6w(at("stick")), true);
  assert.equal(walkedBy6w(at("unaided")), true);
  assert.equal(walkedBy6w(at("walker")), false);
  assert.equal(walkedBy6w(at(null)), false);
  assert.equal(walkedBy6w([]), false);
});

test("k at the pipeline: 5 similar cases are shown, 4 say nothing at all", () => {
  const five = matchCases(her, many(5), opts);
  assert.equal(five.status, "ok");
  assert.equal(five.status === "ok" && five.summary.n, 5);
  // Four alike plus one with another condition: the four can never make a group of 5.
  const four = matchCases(her, [...many(4), mk({ dxGroup: "M06", side: "both" })], opts);
  assert.deepEqual(four, { status: "too_few" }, "no count, no cases");
});

test("cases that aren't eligible never count toward k", () => {
  for (const over of [
    { consent: false },
    { monthsSince: 3 },
    { ageBand: "0-17" as const },
    { sensitive: true },
    { dxGroup: "F32" },
  ]) {
    const r = matchCases(her, [...many(4), ...many(3, over)], opts);
    assert.equal(r.status, "too_few", JSON.stringify(over));
  }
});

test("cases under the threshold aren't similar", () => {
  // Another condition on both knees, without diabetes: far from her.
  const r = matchCases(her, many(10, { dxGroup: "M06", side: "both", diabetes: false }), opts);
  assert.equal(r.status, "too_few");
  // A man otherwise like her is 85% similar on what is shown: he counts.
  const men = matchCases(her, many(5, { sex: "M" }), opts);
  assert.equal(men.status === "ok" && men.cases[0]!.similarity, 85);
});

test("8 cases, numbered from 1, ordered by the shown %, each kind shown; the summary counts them all", () => {
  const far = { side: "left", diabetes: false, hypertension: false } as const;
  const pool = [...many(12), ...many(6, { side: "left" }), ...many(5, far)];
  const r = matchCases(her, pool, opts);
  assert.ok(r.status === "ok");
  assert.equal(r.cases.length, 8);
  assert.deepEqual(
    r.cases.map((c) => c.n),
    [1, 2, 3, 4, 5, 6, 7, 8],
  );
  const pcts = r.cases.map((c) => c.similarity);
  assert.deepEqual(
    pcts,
    [...pcts].sort((a, b) => b - a),
  );
  assert.deepEqual(pcts, [100, 100, 100, 100, 95, 95, 95, 95], "the left knees too, not 8 alike");
  assert.deepEqual(
    r.cases.map((c) => c.features.side),
    ["right", "right", "right", "right", "left", "left", "left", "left"],
  );
  assert.equal(r.summary.n, 18, "12 alike and 6 on the left knee; not the 5 that also lack diabetes and BP");
  for (const c of r.cases) assert.ok(c.similarity >= THRESHOLD);
});

test("the summary's count is banded when small", () => {
  const most = matchCases(her, [...many(18), ...many(2, { progress: at("walker") })], opts);
  assert.ok(most.status === "ok");
  assert.deepEqual(most.summary, { n: 20, measure: "walk_stick_6w", count: { kind: "most", m: 15 } });
  const few = matchCases(her, [...many(3), ...many(7, { progress: at("walker") })], opts);
  assert.ok(few.status === "ok");
  assert.deepEqual(few.summary.count, { kind: "fewer", k: 5 });
  const exact = matchCases(her, [...many(7), ...many(6, { progress: at("walker") })], opts);
  assert.ok(exact.status === "ok");
  assert.deepEqual(exact.summary.count, { kind: "exact", x: 7 });
});

test("the % and the phrases come from the shown fields only", () => {
  // Three are 70+ and two 60-69: all five are shown as "60+", so none is said to be 70+.
  const pool = [...many(3), ...many(2, { ageBand: "60-69" })];
  const r = matchCases(her, pool, opts);
  assert.ok(r.status === "ok");
  const masked = maskPool(pool);
  for (const c of r.cases) {
    assert.equal(c.features.ageBand, "60+");
    assert.equal(c.similarity, round5(similarity(her, masked.get(pool[0]!.id)!.shown)));
    assert.doesNotMatch(JSON.stringify(c), /70\+|60-69|60–69/);
  }
  assert.equal(new Set(r.cases.map((c) => c.similarity)).size, 1, "all five look alike, so score alike");
});

test("a case shows no id, date, hospital, doctor or flag, and matches the schema", () => {
  const r = matchCases(her, many(9), opts);
  assert.ok(r.status === "ok");
  for (const c of r.cases) {
    ShownCase.parse(c);
    assert.deepEqual(Object.keys(c).sort(), [
      "differs",
      "features",
      "matches",
      "n",
      "progress",
      "similarity",
      "since",
    ]);
    assert.doesNotMatch(JSON.stringify(c), /"m0|h-test|monthsSince|consent|demo|sensitive|hospital/);
  }
});

test("the 1-year progress is hidden when the time since surgery was coarsened", () => {
  const pool = [...many(3), ...many(2, { monthsSince: 8 })];
  const r = matchCases(her, pool, opts);
  assert.ok(r.status === "ok");
  for (const c of r.cases) {
    assert.equal(c.since, "6m+");
    assert.ok(!c.progress.some((p) => p.at === "1y"));
  }
});

test("some cases hidden: a lone case is never shown, and the reply says some are hidden", () => {
  const r = matchCases(her, [...many(6), mk({ ageBand: "40-49", sex: "M" })], opts);
  assert.ok(r.status === "ok");
  assert.equal(r.someHidden, true);
  assert.equal(r.summary.n, 6);
  const none = matchCases(her, many(6), opts);
  assert.equal(none.status === "ok" && none.someHidden, false);
});

test("the same case is shown the same way to everyone who asks", () => {
  const pool = [...many(6), ...many(5, { ageBand: "60-69", side: "left" }), ...many(5, { diabetes: false })];
  const other: Features = { ...her, ageBand: "60-69", side: "left", diabetes: false };
  const a = matchCases(her, pool, { ...opts, threshold: 0, showMax: 99 });
  const b = matchCases(other, pool, { ...opts, threshold: 0, showMax: 99 });
  assert.ok(a.status === "ok" && b.status === "ok");
  const shownSet = (r: typeof a) =>
    r.status === "ok" && r.cases.map((c) => JSON.stringify([c.features, c.since])).sort();
  assert.deepEqual(shownSet(a), shownSet(b));
});
