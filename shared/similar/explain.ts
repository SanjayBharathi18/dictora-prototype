import type { LangCode } from "../schemas/api.ts";
import type { ProcedureId } from "../record/procedures.ts";
import type { Phrase, ShownCase, Summary } from "../schemas/similar.ts";
import { t, type Vars } from "../i18n/t.ts";
import { ui, type P5Key } from "../i18n/ui/p5.ts";
import {
  ageText,
  bmiText,
  featureMatch,
  hba1cText,
  klText,
  type FeatureName,
  type Features,
  type ShownFeatures,
} from "./similarity.ts";

/**
 * What a similar past patient shares with her, and what differs, as fixed phrases (platform.md §4.5: she hears
 * P5 only through fixed phrases). Every phrase describes a value the case shows, so nothing masked can leak
 * into the words; her own value only decides which list the phrase goes in.
 *
 *   explain(her, shown, "knee") → { matches: [p5.dx.M17, p5.f.age{band:"60+"}, p5.f.sex.F], differs: [p5.f.noDiabetes] }
 *   phraseText({ key: "p5.f.age", vars: { band: "70+" } }, "ta-IN") → "வயது 70+"
 */

export type Joint = "knee" | "hip";

export const jointOf = (procedure: ProcedureId): Joint => (procedure === "thr" ? "hip" : "knee");

/** A phrase whose key the compiler checks. */
export type P5Phrase = { key: P5Key; vars: Vars };

const ph = (key: P5Key, vars: Vars = {}): P5Phrase => ({ key, vars });

export const isP5Key = (key: string): key is P5Key => key.startsWith("p5.") && Object.hasOwn(ui, key);

/** The order details are listed and spoken in: the condition first, as it counts most. */
export const EXPLAIN_ORDER: readonly FeatureName[] = [
  "dxGroup",
  "ageBand",
  "sex",
  "side",
  "kl",
  "diabetes",
  "hypertension",
  "bmiBand",
  "hba1cBand",
];

function dxPhrase(code: string): P5Phrase {
  const key = `p5.dx.${code}`;
  return isP5Key(key) ? ph(key) : ph("p5.f.dxCode", { code });
}

/** One detail as a phrase ("age 60+", "right knee", "no diabetes"), or null when it isn't known or shown. */
export function describe(f: ShownFeatures, name: FeatureName, joint: Joint): P5Phrase | null {
  switch (name) {
    case "ageBand":
      return f.ageBand === null ? null : ph("p5.f.age", { band: ageText(f.ageBand) });
    case "sex":
      return f.sex === null ? null : ph(`p5.f.sex.${f.sex}`);
    case "dxGroup":
      return f.dxGroup === null ? null : dxPhrase(f.dxGroup);
    case "side":
      return f.side === null ? null : ph(`p5.f.${f.side}.${joint}`);
    case "kl":
      return f.kl === null ? null : ph("p5.f.kl", { grade: klText(f.kl) });
    case "diabetes":
      return f.diabetes === null ? null : ph(f.diabetes ? "p5.f.diabetes" : "p5.f.noDiabetes");
    case "hypertension":
      return f.hypertension === null ? null : ph(f.hypertension ? "p5.f.htn" : "p5.f.noHtn");
    case "bmiBand":
      return f.bmiBand === null ? null : ph("p5.f.bmi", { band: bmiText(f.bmiBand) });
    case "hba1cBand":
      return f.hba1cBand === null ? null : ph("p5.f.hba1c", { band: hba1cText(f.hba1cBand) });
  }
}

/**
 * The case's shown details, split into "like you" (equal, or hers lies inside the shown band: match ≥ 0.75)
 * and "different". A detail unknown on either side is in neither: it wasn't compared.
 */
export function explain(
  her: Features,
  shown: ShownFeatures,
  joint: Joint,
): { matches: P5Phrase[]; differs: P5Phrase[] } {
  const matches: P5Phrase[] = [];
  const differs: P5Phrase[] = [];
  for (const name of EXPLAIN_ORDER) {
    const m = featureMatch(her, shown, name);
    const phrase = describe(shown, name, joint);
    if (m === null || !phrase) continue;
    (m >= 0.75 ? matches : differs).push(phrase);
  }
  return { matches, differs };
}

/** A phrase in her language. Values that are `p5.` keys are translated first; a key that isn't P5's says nothing. */
export function phraseText(p: Phrase, lang: LangCode): string {
  if (!isP5Key(p.key)) return "";
  const vars: Vars = {};
  for (const [name, v] of Object.entries(p.vars))
    vars[name] = typeof v === "string" && isP5Key(v) ? t(v, lang) : v;
  return t(p.key, lang, vars);
}

/** The summary line [P5.3], with its banded count. */
export function summaryPhrase(s: Summary): P5Phrase {
  switch (s.count.kind) {
    case "exact":
      return ph("p5.summary.exact", { n: s.n, x: s.count.x });
    case "fewer":
      return ph("p5.summary.fewer", { n: s.n, k: s.count.k });
    case "most":
      return ph("p5.summary.most", { n: s.n, m: s.count.m });
    case "all":
      return ph("p5.summary.all", { n: s.n });
    case "none":
      return ph("p5.summary.none", { n: s.n });
  }
}

const list = (phrases: readonly Phrase[], lang: LangCode) =>
  phrases.map((p) => phraseText(p, lang)).join(", ");

/** One case, as said: its %, what's like her, what differs, and how it was at 6 weeks. */
export function caseSpeech(c: ShownCase, lang: LangCode): string {
  const parts = [t("p5.say.case", lang, { n: c.n, pct: c.similarity })];
  if (c.matches.length) parts.push(t("p5.say.like", lang, { list: list(c.matches, lang) }));
  if (c.differs.length) parts.push(t("p5.say.different", lang, { list: list(c.differs, lang) }));
  const six = c.progress.find((p) => p.at === "6w");
  if (six?.walking && six.pain)
    parts.push(
      t("p5.say.at6w", lang, {
        walking: t(`p5.walking.${six.walking}` satisfies P5Key, lang),
        pain: t(`p5.pain.${six.pain}` satisfies P5Key, lang),
      }),
    );
  return parts.join(" ");
}

/** A heading said as a sentence, so the voice pauses after it (speak() splits at full stops). */
function sentence(text: string, lang: LangCode): string {
  const s = text.trim();
  if (!s || /[.!?।]$/.test(s)) return s;
  return `${s}${lang === "hi-IN" || lang === "bn-IN" ? "।" : "."}`;
}

/**
 * What Play says: the heading (`intro`, already in her language), the summary, then the first `maxCases`
 * cases, and how many more are on the screen. Fixed phrases only.
 */
export function spokenText(
  r: { intro: string; summary: Summary | null; cases: readonly ShownCase[] },
  lang: LangCode,
  maxCases = 3,
): string {
  const parts = [sentence(r.intro, lang)];
  if (r.summary) parts.push(phraseText(summaryPhrase(r.summary), lang));
  for (const c of r.cases.slice(0, maxCases)) parts.push(caseSpeech(c, lang));
  if (r.cases.length > maxCases) parts.push(t("p5.say.more", lang, { m: r.cases.length - maxCases }));
  return parts.filter((s) => s.trim()).join(" ");
}
