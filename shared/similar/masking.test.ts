import { test } from "node:test";
import assert from "node:assert/strict";
import type { ProgressPoint } from "../schemas/similar.ts";
import {
  eligible,
  exclusion,
  generalise,
  isSensitiveGroup,
  K,
  LADDER,
  maskCount,
  maskPool,
  shownProgress,
  sinceOf,
  type OutcomeCase,
} from "./masking.ts";

const progress: ProgressPoint[] = [
  { at: "2w", walking: "walker", pain: "moderate", stairs: "unable", daily: "needs_help" },
  { at: "6w", walking: "stick", pain: "mild", stairs: "with_help", daily: "some_help" },
  { at: "3m", walking: "unaided", pain: "mild", stairs: "independent", daily: "independent" },
  { at: "1y", walking: "unaided", pain: "none", stairs: "independent", daily: "independent" },
];

let seq = 0;
/** A consented, eligible case 14 months after a right TKR; `over` changes what a test needs. */
function mk(over: Partial<OutcomeCase> = {}): OutcomeCase {
  seq += 1;
  return {
    id: `c${String(seq).padStart(4, "0")}`,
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
    progress,
    sensitive: false,
    consent: true,
    demo: true,
    ...over,
  };
}
const many = (n: number, over: Partial<OutcomeCase> = {}) => Array.from({ length: n }, () => mk(over));
const levelName = (m: ReturnType<typeof maskPool>, id: string) => {
  const r = m.get(id);
  return r === undefined ? "missing" : r === null ? "hidden" : LADDER[r.level];
};

test("k is 5", () => {
  assert.equal(K, 5);
});

test("only opted-in adults without a sensitive condition, 6 months or more after surgery, are eligible", () => {
  assert.equal(exclusion(mk()), null);
  assert.equal(exclusion(mk({ consent: false })), "no_consent");
  assert.equal(exclusion(mk({ ageBand: "0-17" })), "child");
  assert.equal(exclusion(mk({ sensitive: true })), "sensitive", "medico-legal, VIP or staff");
  assert.equal(exclusion(mk({ dxGroup: "F32" })), "sensitive", "mental illness");
  assert.equal(exclusion(mk({ dxGroup: "B20" })), "sensitive", "HIV");
  assert.equal(exclusion(mk({ dxGroup: "O80" })), "sensitive", "childbirth");
  assert.equal(exclusion(mk({ monthsSince: 5 })), "recent");
  assert.equal(exclusion(mk({ monthsSince: 6 })), null);
  assert.equal(eligible(mk({ monthsSince: 0 })), false);
});

test("sensitive ICD-10 groups, at their edges", () => {
  for (const code of [
    "A50",
    "A64",
    "B24",
    "F01",
    "F99",
    "N97",
    "O00",
    "O99",
    "Q90",
    "R75",
    "T74",
    "X85",
    "Y09",
    "Z21",
  ])
    assert.ok(isSensitiveGroup(code), code);
  for (const code of [
    "A49",
    "A65",
    "B19",
    "B25",
    "M17",
    "M06",
    "N95",
    "R74",
    "T77",
    "Y10",
    "Z29",
    "Z40",
    "E11",
  ])
    assert.ok(!isSensitiveGroup(code), code);
  assert.ok(isSensitiveGroup("f32.1"), "lower case, with a subcode");
});

test("time since surgery is a bucket", () => {
  assert.equal(sinceOf(6), "6m");
  assert.equal(sinceOf(11), "6m");
  assert.equal(sinceOf(12), "1y");
});

test("the k-check boundary: 5 alike are shown exactly, 4 alike are not shown", () => {
  const five = many(5);
  const m5 = maskPool(five);
  for (const c of five) assert.equal(levelName(m5, c.id), "exact");
  assert.deepEqual(m5.get(five[0]!.id)?.shown, {
    ageBand: "70+",
    sex: "F",
    dxGroup: "M17",
    side: "right",
    kl: 4,
    diabetes: true,
    hypertension: true,
    bmiBand: "25-29.9",
    hba1cBand: "7-8.9",
    since: "1y",
  });
  const four = many(4);
  const m4 = maskPool(four);
  for (const c of four) assert.equal(levelName(m4, c.id), "hidden");
  assert.equal(maskPool(five, 6).get(five[0]!.id), null, "k is a parameter");
});

test("each ladder step, mildest first", () => {
  const steps: [string, OutcomeCase[], Partial<Record<string, unknown>>][] = [
    ["drop_hba1c", [...many(3), ...many(2, { hba1cBand: "9+" })], { hba1cBand: null, bmiBand: "25-29.9" }],
    ["drop_bmi", [...many(3), ...many(2, { bmiBand: "30+" })], { bmiBand: null, ageBand: "70+" }],
    ["widen_age", [...many(3), ...many(2, { ageBand: "60-69" })], { ageBand: "60+", side: "right" }],
    ["merge_side", [...many(3), ...many(2, { side: "left" })], { side: "one", kl: 4 }],
    ["band_kl", [...many(3), ...many(2, { kl: 3 })], { kl: "3-4", since: "1y" }],
    ["coarsen_time", [...many(3), ...many(2, { monthsSince: 8 })], { since: "6m+", diabetes: true }],
    [
      "drop_comorbidities",
      [...many(3), ...many(2, { diabetes: false })],
      { diabetes: null, hypertension: null },
    ],
  ];
  for (const [step, pool, expect] of steps) {
    const m = maskPool(pool);
    for (const c of pool) {
      assert.equal(levelName(m, c.id), step, `${step}: ${c.id}`);
      const shown = m.get(c.id)!.shown as Record<string, unknown>;
      for (const [field, value] of Object.entries(expect))
        assert.equal(shown[field], value, `${step}: ${field}`);
      assert.equal(shown.sex, "F", "sex is never generalised");
      assert.equal(shown.dxGroup, "M17", "the condition is never generalised");
    }
  }
  assert.deepEqual(
    generalise(mk({ side: "both" }), LADDER.indexOf("merge_side")).side,
    "both",
    "both stays both",
  );
});

test("a case that can't be grouped is hidden: a lone man, a lone condition", () => {
  const women = many(6);
  const man = mk({ sex: "M" });
  const ra = mk({ dxGroup: "M06" });
  const m = maskPool([...women, man, ra]);
  for (const c of women) assert.equal(levelName(m, c.id), "exact");
  assert.equal(m.get(man.id), null);
  assert.equal(m.get(ra.id), null);
});

test("a rare case is never shown in a combination of its own", () => {
  // Five alike are shown exactly. A sixth that differs only in HbA1c would be shown as "HbA1c not shown"
  // on its own, which singles it out: it is hidden instead.
  const group = many(5);
  const odd = mk({ hba1cBand: "9+" });
  const m = maskPool([...group, odd]);
  for (const c of group) assert.equal(levelName(m, c.id), "exact");
  assert.equal(m.get(odd.id), null);
  // But when it would look exactly like cases already shown, it joins them.
  const noLab = many(5, { hba1cBand: null });
  const withLab = mk({ hba1cBand: "9+" });
  const m2 = maskPool([...noLab, withLab]);
  assert.equal(levelName(m2, withLab.id), "drop_hba1c");
  assert.deepEqual(m2.get(withLab.id)!.shown, m2.get(noLab[0]!.id)!.shown);
});

test("every shown combination is shown for at least k cases", () => {
  const pick = <T>(list: readonly T[], i: number): T => list[i % list.length]!;
  const pool = Array.from({ length: 120 }, (_, i) =>
    mk({
      ageBand: pick(["60-69", "70+", "50-59"] as const, i),
      side: pick(["right", "left", "both"] as const, i * 7),
      kl: pick([2, 3, 4] as const, i * 5),
      diabetes: i % 4 === 0,
      hypertension: i % 2 === 0,
      bmiBand: i % 5 === 0 ? "30+" : "25-29.9",
      monthsSince: 6 + (i % 13),
      sex: i % 10 === 0 ? "M" : "F",
    }),
  );
  const m = maskPool(pool);
  const count = new Map<string, number>();
  for (const r of m.values())
    if (r) count.set(JSON.stringify(r.shown), (count.get(JSON.stringify(r.shown)) ?? 0) + 1);
  for (const [combo, n] of count) assert.ok(n >= K, `${combo} shown ${n} times`);
  assert.ok([...m.values()].filter(Boolean).length > 60, "most cases are still shown");
});

test("masking depends on the pool only: the same whatever the order or the query", () => {
  const pool = [
    ...many(4),
    ...many(3, { ageBand: "60-69" }),
    ...many(5, { side: "left", diabetes: false }),
    mk({ sex: "M" }),
  ];
  const a = maskPool(pool);
  const b = maskPool([...pool].reverse());
  assert.deepEqual([...a.entries()].sort(), [...b.entries()].sort());
});

test("summary counts: small cells and small remainders are banded", () => {
  assert.deepEqual(maskCount(0, 20), { kind: "none" });
  assert.deepEqual(maskCount(20, 20), { kind: "all" });
  assert.deepEqual(maskCount(4, 20), { kind: "fewer", k: 5 });
  assert.deepEqual(maskCount(1, 20), { kind: "fewer", k: 5 });
  assert.deepEqual(maskCount(5, 20), { kind: "exact", x: 5 });
  assert.deepEqual(maskCount(15, 20), { kind: "exact", x: 15 });
  assert.deepEqual(maskCount(16, 20), { kind: "most", m: 15 });
  assert.deepEqual(maskCount(19, 20), { kind: "most", m: 15 });
});

test("the 1-year progress is shown only when a year is shown to have passed", () => {
  assert.deepEqual(
    shownProgress(progress, "1y").map((p) => p.at),
    ["2w", "6w", "3m", "1y"],
  );
  assert.deepEqual(
    shownProgress(progress, "6m+").map((p) => p.at),
    ["2w", "6w", "3m"],
  );
  assert.deepEqual(
    shownProgress(progress, "6m").map((p) => p.at),
    ["2w", "6w", "3m"],
  );
});
