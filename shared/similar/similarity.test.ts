import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ageBand,
  ageText,
  bmiBand,
  bmiOf,
  bmiText,
  featureMatch,
  FEATURE_NAMES,
  hba1cBand,
  hba1cText,
  klBand,
  klText,
  round5,
  similarity,
  WEIGHTS,
  widenAge,
  type Features,
  type ShownFeatures,
} from "./similarity.ts";

/** Meenakshi as her record has her: 74, a woman, right knee OA, diabetes and blood pressure; no X-ray grade. */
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

const none: ShownFeatures = {
  ageBand: null,
  sex: null,
  dxGroup: null,
  side: null,
  kl: null,
  diabetes: null,
  hypertension: null,
  bmiBand: null,
  hba1cBand: null,
};

test("age bands are 10 years wide, top-coded at 70+, children apart", () => {
  assert.equal(ageBand(17), "0-17");
  assert.equal(ageBand(18), "18-29");
  assert.equal(ageBand(29), "18-29");
  assert.equal(ageBand(30), "30-39");
  assert.equal(ageBand(64), "60-69");
  assert.equal(ageBand(69), "60-69");
  assert.equal(ageBand(70), "70+");
  assert.equal(ageBand(96), "70+");
  for (const bad of [null, undefined, -1, Number.NaN]) assert.equal(ageBand(bad), null);
  assert.equal(widenAge("18-29"), "18-39");
  assert.equal(widenAge("50-59"), "40-59");
  assert.equal(widenAge("70+"), "60+");
  assert.equal(widenAge("0-17"), "0-17");
});

test("BMI and HbA1c become bands; implausible values are unknown", () => {
  assert.equal(Math.round(bmiOf(60, 160)! * 10) / 10, 23.4);
  assert.equal(bmiOf(60, null), null);
  assert.equal(bmiOf(600, 160), null);
  assert.equal(bmiBand(18.4), "lt18.5");
  assert.equal(bmiBand(18.5), "18.5-24.9");
  assert.equal(bmiBand(24.99), "18.5-24.9");
  assert.equal(bmiBand(25), "25-29.9");
  assert.equal(bmiBand(30), "30+");
  assert.equal(bmiBand(5), null);
  assert.equal(hba1cBand(6.9), "lt7");
  assert.equal(hba1cBand(7), "7-8.9");
  assert.equal(hba1cBand(8.9), "7-8.9");
  assert.equal(hba1cBand(9), "9+");
  assert.equal(hba1cBand(2), null, "not a percentage HbA1c");
  assert.equal(klBand(2), "0-2");
  assert.equal(klBand(3), "3-4");
});

test("display text uses digits and symbols every voice can read", () => {
  assert.equal(ageText("60-69"), "60–69");
  assert.equal(ageText("70+"), "70+");
  assert.equal(bmiText("lt18.5"), "<18.5");
  assert.equal(bmiText("25-29.9"), "25–29.9");
  assert.equal(hba1cText("lt7"), "<7%");
  assert.equal(hba1cText("7-8.9"), "7–8.9%");
  assert.equal(hba1cText("9+"), "≥9%");
  assert.equal(klText(4), "4");
  assert.equal(klText("3-4"), "3–4");
});

test("the similarity % is rounded to the nearest 5", () => {
  assert.equal(round5(82.4), 80);
  assert.equal(round5(82.5), 85);
  assert.equal(round5(91.07), 90);
  assert.equal(round5(100), 100);
  assert.equal(round5(0), 0);
});

test("weights sum to 100, the condition counts most, and medicines are not a feature", () => {
  assert.equal(
    FEATURE_NAMES.reduce((s, n) => s + WEIGHTS[n], 0),
    100,
  );
  assert.equal(Math.max(...FEATURE_NAMES.map((n) => WEIGHTS[n])), WEIGHTS.dxGroup);
  assert.ok(!FEATURE_NAMES.some((n) => /medic|drug|rx/i.test(n)));
});

test("partial credit: inside a generalised value 0.75, next to it 0.5", () => {
  const m = (shown: Partial<ShownFeatures>, name: keyof Features) =>
    featureMatch(her, { ...none, ...shown }, name);
  assert.equal(m({ ageBand: "70+" }, "ageBand"), 1);
  assert.equal(m({ ageBand: "60+" }, "ageBand"), 0.75);
  assert.equal(m({ ageBand: "60-69" }, "ageBand"), 0.5);
  assert.equal(m({ ageBand: "50-59" }, "ageBand"), 0);
  assert.equal(m({ ageBand: "40-59" }, "ageBand"), 0);
  assert.equal(m({ side: "right" }, "side"), 1);
  assert.equal(m({ side: "one" }, "side"), 0.75);
  assert.equal(m({ side: "left" }, "side"), 0.5);
  assert.equal(m({ side: "both" }, "side"), 0);
  assert.equal(featureMatch({ ...her, side: "both" }, { ...none, side: "one" }, "side"), 0);
  assert.equal(featureMatch({ ...her, kl: 4 }, { ...none, kl: 4 }, "kl"), 1);
  assert.equal(featureMatch({ ...her, kl: 4 }, { ...none, kl: "3-4" }, "kl"), 0.75);
  assert.equal(featureMatch({ ...her, kl: 4 }, { ...none, kl: 3 }, "kl"), 0.5);
  assert.equal(featureMatch({ ...her, kl: 4 }, { ...none, kl: "0-2" }, "kl"), 0);
  assert.equal(featureMatch({ ...her, bmiBand: "30+" }, { ...none, bmiBand: "25-29.9" }, "bmiBand"), 0.5);
  assert.equal(featureMatch({ ...her, hba1cBand: "9+" }, { ...none, hba1cBand: "lt7" }, "hba1cBand"), 0);
  assert.equal(m({ diabetes: true }, "diabetes"), 1);
  assert.equal(m({ diabetes: false }, "diabetes"), 0);
  assert.equal(m({ sex: "M" }, "sex"), 0);
});

test("an unknown never counts for or against", () => {
  assert.equal(featureMatch(her, { ...none, kl: 3 }, "kl"), null, "her grade isn't in the record");
  assert.equal(featureMatch(her, none, "diabetes"), null, "not shown");
  const full: ShownFeatures = { ...her, kl: 2, bmiBand: "30+", hba1cBand: "9+" };
  assert.equal(similarity(her, full), 100, "what she doesn't have in the record is left out");
  assert.equal(similarity(her, none), 0);
  assert.equal(similarity({ ...her, dxGroup: null, ageBand: null, sex: null }, { ...none, kl: 3 }), 0);
});

test("a worked example: a generalised case", () => {
  const shown: ShownFeatures = {
    ...none,
    ageBand: "60+",
    sex: "F",
    dxGroup: "M17",
    side: "one",
    kl: "3-4",
    diabetes: true,
    hypertension: false,
  };
  // age 15×0.75 + sex 10 + dx 20 + side 10×0.75 + diabetes 10 + blood pressure 0, over 70 (KL unknown for her)
  assert.equal(similarity(her, shown), ((11.25 + 10 + 20 + 7.5 + 10) / 70) * 100);
  assert.equal(round5(similarity(her, shown)), 85);
  assert.equal(round5(similarity(her, { ...shown, sex: "M" })), 70, "a man");
  assert.equal(round5(similarity(her, { ...shown, dxGroup: "M06" })), 55, "another condition");
});
