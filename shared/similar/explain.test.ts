import { test } from "node:test";
import assert from "node:assert/strict";
import { LANGUAGES } from "../i18n/languages.ts";
import { ui } from "../i18n/ui/p5.ts";
import type { ShownCase, Summary } from "../schemas/similar.ts";
import {
  caseSpeech,
  describe,
  EXPLAIN_ORDER,
  explain,
  isP5Key,
  jointOf,
  phraseText,
  spokenText,
  summaryPhrase,
  type Joint,
} from "./explain.ts";
import { maskCount } from "./masking.ts";
import {
  AGE_BANDS,
  BMI_BANDS,
  HBA1C_BANDS,
  KL_BANDS,
  SEXES,
  WIDE_AGE_BANDS,
  type Features,
  type ShownFeatures,
} from "./similarity.ts";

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

const shown: ShownFeatures = {
  ageBand: "60+",
  sex: "F",
  dxGroup: "M17",
  side: "one",
  kl: "3-4",
  diabetes: false,
  hypertension: true,
  bmiBand: "25-29.9",
  hba1cBand: null,
};

const keys = (list: { key: string }[]) => list.map((p) => p.key);

test("the joint follows the procedure", () => {
  assert.equal(jointOf("tkr"), "knee");
  assert.equal(jointOf("thr"), "hip");
});

test("like her, and different, from the shown fields; what she lacks isn't compared", () => {
  const { matches, differs } = explain(her, shown, "knee");
  assert.deepEqual(keys(matches), ["p5.dx.M17", "p5.f.age", "p5.f.sex.F", "p5.f.one.knee", "p5.f.htn"]);
  assert.deepEqual(matches[1]!.vars, { band: "60+" }, "the shown band, not hers");
  assert.deepEqual(keys(differs), ["p5.f.noDiabetes"]);
  const all = JSON.stringify({ matches, differs });
  assert.ok(!all.includes("kl") && !all.includes("bmi"), "her grade and BMI aren't in her record");
});

test("adjacent values are different; other sides and joints are said plainly", () => {
  const r = explain(her, { ...shown, ageBand: "60-69", side: "left", diabetes: true }, "knee");
  assert.deepEqual(keys(r.differs), ["p5.f.age", "p5.f.left.knee"]);
  assert.deepEqual(r.differs[0]!.vars, { band: "60–69" });
  const hip = explain({ ...her, side: "both" }, { ...shown, side: "one" }, "hip");
  assert.ok(keys(hip.differs).includes("p5.f.one.hip"));
});

test("phrases come from shown fields only: a field that isn't shown says nothing", () => {
  const hidden: ShownFeatures = {
    ...shown,
    bmiBand: null,
    hba1cBand: null,
    diabetes: null,
    hypertension: null,
  };
  const herFull: Features = { ...her, kl: 4, bmiBand: "30+", hba1cBand: "9+" };
  const r = explain(herFull, hidden, "knee");
  const text = [...r.matches, ...r.differs].map((p) => phraseText(p, "en-IN")).join(" | ");
  assert.doesNotMatch(text, /BMI|HbA1c|diabetes|blood pressure/);
  assert.match(text, /KL grade 3–4 on X-ray/);
  // Whatever her values, the words are the same; only the list changes.
  const other = explain({ ...herFull, ageBand: "18-29", sex: "M" }, hidden, "knee");
  assert.deepEqual(
    [...other.matches, ...other.differs].map((p) => phraseText(p, "en-IN")).sort(),
    [...r.matches, ...r.differs].map((p) => phraseText(p, "en-IN")).sort(),
  );
});

test("every phrase that can be made is in the dictionary, in all 7 languages", () => {
  const made = new Set<string>();
  const add = (k: string) => made.add(k);
  const values: Partial<Record<keyof ShownFeatures, readonly unknown[]>> = {
    ageBand: [...AGE_BANDS, ...WIDE_AGE_BANDS],
    sex: SEXES,
    dxGroup: ["M17", "M16", "M06", "M87", "M19", "M05"],
    side: ["right", "left", "both", "one"],
    kl: [0, 1, 2, 3, 4, ...KL_BANDS],
    diabetes: [true, false],
    hypertension: [true, false],
    bmiBand: BMI_BANDS,
    hba1cBand: HBA1C_BANDS,
  };
  for (const joint of ["knee", "hip"] as Joint[])
    for (const name of EXPLAIN_ORDER)
      for (const v of values[name] ?? []) {
        const p = describe({ ...shown, [name]: v } as ShownFeatures, name, joint);
        assert.ok(p, `${name} ${String(v)}`);
        add(p.key);
        for (const value of Object.values(p.vars))
          if (typeof value === "string" && value.startsWith("p5.")) add(value);
      }
  for (const kind of ["exact", "fewer", "most", "all", "none"] as const) {
    const count =
      kind === "exact"
        ? { kind, x: 7 }
        : kind === "fewer"
          ? { kind, k: 5 }
          : kind === "most"
            ? { kind, m: 15 }
            : { kind };
    add(summaryPhrase({ n: 20, measure: "walk_stick_6w", count } as Summary).key);
  }
  for (const k of made) {
    assert.ok(isP5Key(k), k);
    for (const l of LANGUAGES) assert.ok(ui[k as keyof typeof ui][l.code]?.trim(), `${k} ${l.code}`);
  }
  assert.ok(made.has("p5.f.dxCode"), "an unknown condition is said by its code");
});

test("phrases are said in her language, with nested keys translated", () => {
  assert.equal(phraseText({ key: "p5.f.age", vars: { band: "70+" } }, "ta-IN"), "வயது 70+");
  assert.equal(phraseText({ key: "p5.dx.M17", vars: {} }, "ta-IN"), "முழங்கால் மூட்டுத் தேய்மானம் (M17)");
  assert.equal(phraseText({ key: "p5.f.right.knee", vars: {} }, "hi-IN"), "दायाँ घुटना");
  assert.equal(phraseText({ key: "me.title", vars: {} }, "en-IN"), "", "only P5's own keys");
  assert.equal(phraseText({ key: "p5.nope", vars: {} }, "en-IN"), "");
});

test("the summary line, with its banded count", () => {
  const s = (x: number, n: number): Summary => ({ n, measure: "walk_stick_6w", count: maskCount(x, n) });
  assert.equal(
    phraseText(summaryPhrase(s(14, 20)), "en-IN"),
    "Of 20 similar patients here, 14 walked with a stick or better by 6 weeks.",
  );
  assert.equal(
    phraseText(summaryPhrase(s(18, 20)), "en-IN"),
    "Of 20 similar patients here, more than 15 walked with a stick or better by 6 weeks.",
  );
  assert.equal(
    phraseText(summaryPhrase(s(2, 20)), "en-IN"),
    "Of 20 similar patients here, fewer than 5 walked with a stick or better by 6 weeks.",
  );
  assert.equal(
    phraseText(summaryPhrase(s(9, 9)), "en-IN"),
    "All 9 similar patients here walked with a stick or better by 6 weeks.",
  );
  assert.match(phraseText(summaryPhrase(s(14, 20)), "ta-IN"), /20 நோயாளிகளில், 14 பேர்/);
});

const one: ShownCase = {
  n: 1,
  similarity: 85,
  features: shown,
  since: "1y",
  progress: [
    { at: "2w", walking: "walker", pain: "moderate", stairs: "unable", daily: "needs_help" },
    { at: "6w", walking: "stick", pain: "mild", stairs: "with_help", daily: "some_help" },
  ],
  ...explain(her, shown, "knee"),
};

test("a case, as said in English and in Tamil", () => {
  assert.equal(
    caseSpeech(one, "en-IN"),
    "Patient 1: 85 percent similar. Like you: knee osteoarthritis (M17), age 60+, woman, one knee, high blood " +
      "pressure. Different: no diabetes. At 6 weeks: walked with a stick; pain: mild.",
  );
  const ta = caseSpeech(one, "ta-IN");
  assert.match(ta, /^நோயாளி 1: 85 சதவீதம் ஒத்திருக்கிறார்\./);
  assert.match(ta, /உங்களைப் போலவே: முழங்கால் மூட்டுத் தேய்மானம் \(M17\), வயது 60\+, பெண், ஒரு முழங்கால்/);
  assert.match(ta, /வேறுபாடு: சர்க்கரை நோய் இல்லை\./);
  assert.match(ta, /6 வாரங்களில்: கைத்தடி உதவியுடன் நடந்தார்; வலி: லேசானது\./);
  assert.equal(caseSpeech({ ...one, progress: [] }, "en-IN").includes("6 weeks"), false, "no 6-week point");
});

test("Play says fixed phrases only, in her language, with nothing left untranslated", () => {
  const summary: Summary = { n: 20, measure: "walk_stick_6w", count: maskCount(17, 20) };
  const cases = [1, 2, 3, 4, 5].map((n) => ({ ...one, n }));
  for (const l of LANGUAGES) {
    const text = spokenText({ intro: "Banyan Tree", summary, cases }, l.code);
    assert.doesNotMatch(text, /p5\.|\{|\}/, l.code);
  }
  const ta = spokenText({ intro: "பன்யன் ட்ரீ", summary, cases }, "ta-IN");
  assert.match(ta, /[\u0B80-\u0BFF]/);
  assert.equal(ta.match(/நோயாளி \d:/g)?.length, 3, "three cases are spoken");
  assert.match(ta, /மேலும் 2 பேர் திரையில் உள்ளனர்\.$/);
  // The heading ends as a sentence, so the voice pauses before the summary.
  assert.match(ta, /^பன்யன் ட்ரீ\. இங்கு/);
  assert.match(spokenText({ intro: "बन्यन ट्री", summary, cases: [] }, "hi-IN"), /^बन्यन ट्री। /);
  assert.equal(spokenText({ intro: "X", summary: null, cases: [] }, "en-IN"), "X.");
  assert.equal(spokenText({ intro: "X?", summary: null, cases: [] }, "en-IN"), "X?");
});
