import type { Side } from "../record/procedures.ts";

/**
 * P5 · patients like this one (CH-15, platform.md §4.5): the clinical picture a past case is compared on, its
 * bands, and a weighted similarity. Pure, so the server and both views agree. Medicines are never a feature
 * (C1, C20): there is no field for them.
 *
 *   ageBand(72) → "70+"        bmiBand(31.2) → "30+"        hba1cBand(7.9) → "7-8.9"
 *   similarity(her, case) → 0–100 (unrounded)              round5(82.5) → 85
 */

/** 10-year bands, top-coded at 70+ (p5-privacy-law.md §1). Under-18s are stored as "0-17" and never shown. */
export const AGE_BANDS = ["0-17", "18-29", "30-39", "40-49", "50-59", "60-69", "70+"] as const;
export type AgeBand = (typeof AGE_BANDS)[number];

/** The masking ladder's widened bands. */
export const WIDE_AGE_BANDS = ["18-39", "40-59", "60+"] as const;
export type WideAgeBand = (typeof WIDE_AGE_BANDS)[number];

/** WHO adult BMI bands. */
export const BMI_BANDS = ["lt18.5", "18.5-24.9", "25-29.9", "30+"] as const;
export type BmiBand = (typeof BMI_BANDS)[number];

/** HbA1c (%) bands: a result band only, never the value (p5-privacy-law.md §1). */
export const HBA1C_BANDS = ["lt7", "7-8.9", "9+"] as const;
export type Hba1cBand = (typeof HBA1C_BANDS)[number];

export const SEXES = ["F", "M", "O"] as const;
export type Sex = (typeof SEXES)[number];

/** Kellgren–Lawrence grade of knee or hip osteoarthritis on an X-ray, 0–4. */
export type KlGrade = 0 | 1 | 2 | 3 | 4;
export const KL_BANDS = ["0-2", "3-4"] as const;
export type KlBand = (typeof KL_BANDS)[number];

/** A side as shown: "one" is a right or left side after masking merged them. */
export type ShownSide = Side | "one";

/** Her features, or a past case's exact ones. Null = not in the record (never read as "no"). */
export type Features = {
  ageBand: AgeBand | null;
  sex: Sex | null;
  /** ICD-10 3-character group of the condition behind the procedure, e.g. "M17" (knee osteoarthritis). */
  dxGroup: string | null;
  side: Side | null;
  kl: KlGrade | null;
  diabetes: boolean | null;
  hypertension: boolean | null;
  bmiBand: BmiBand | null;
  hba1cBand: Hba1cBand | null;
};

/** A past case's fields as shown after masking: some generalised, some not shown (null). */
export type ShownFeatures = {
  ageBand: AgeBand | WideAgeBand | null;
  sex: Sex | null;
  dxGroup: string | null;
  side: ShownSide | null;
  kl: KlGrade | KlBand | null;
  diabetes: boolean | null;
  hypertension: boolean | null;
  bmiBand: BmiBand | null;
  hba1cBand: Hba1cBand | null;
};

export type FeatureName = keyof Features;

export const FEATURE_NAMES: readonly FeatureName[] = [
  "ageBand",
  "sex",
  "dxGroup",
  "side",
  "kl",
  "diabetes",
  "hypertension",
  "bmiBand",
  "hba1cBand",
];

/** How much each feature counts (sum 100) [P5.2]: the condition first, then age and severity. */
export const WEIGHTS: Readonly<Record<FeatureName, number>> = {
  dxGroup: 20,
  ageBand: 15,
  kl: 15,
  sex: 10,
  side: 10,
  diabetes: 10,
  bmiBand: 10,
  hypertension: 5,
  hba1cBand: 5,
};

export function ageBand(years: number | null | undefined): AgeBand | null {
  if (years == null || !Number.isFinite(years) || years < 0) return null;
  if (years < 18) return "0-17";
  if (years < 30) return "18-29";
  if (years >= 70) return "70+";
  const lo = Math.floor(years / 10) * 10;
  return `${lo}-${lo + 9}` as AgeBand;
}

/** The masking ladder's "widen age": 20-year bands, with 60+ as the top. */
export function widenAge(band: AgeBand): AgeBand | WideAgeBand {
  switch (band) {
    case "18-29":
    case "30-39":
      return "18-39";
    case "40-49":
    case "50-59":
      return "40-59";
    case "60-69":
    case "70+":
      return "60+";
    default:
      return band;
  }
}

/** BMI from weight and height, or null when either is missing or implausible. */
export function bmiOf(
  weightKg: number | null | undefined,
  heightCm: number | null | undefined,
): number | null {
  if (weightKg == null || heightCm == null) return null;
  if (weightKg < 20 || weightKg > 300 || heightCm < 100 || heightCm > 230) return null;
  return weightKg / (heightCm / 100) ** 2;
}

export function bmiBand(bmi: number | null | undefined): BmiBand | null {
  if (bmi == null || !Number.isFinite(bmi) || bmi < 10 || bmi > 80) return null;
  if (bmi < 18.5) return "lt18.5";
  if (bmi < 25) return "18.5-24.9";
  if (bmi < 30) return "25-29.9";
  return "30+";
}

export function hba1cBand(percent: number | null | undefined): Hba1cBand | null {
  if (percent == null || !Number.isFinite(percent) || percent < 3 || percent > 20) return null;
  if (percent < 7) return "lt7";
  if (percent < 9) return "7-8.9";
  return "9+";
}

export function klBand(grade: KlGrade): KlBand {
  return grade >= 3 ? "3-4" : "0-2";
}

/** The similarity % is shown rounded to the nearest 5 [P5.3]. */
export function round5(x: number): number {
  return Math.round(x / 5) * 5;
}

/** Display text of a band or grade: language-neutral digits and symbols, which every voice can read. */
export function ageText(band: AgeBand | WideAgeBand): string {
  return band.replace("-", "–");
}

export function bmiText(band: BmiBand): string {
  return band === "lt18.5" ? "<18.5" : band.replace("-", "–");
}

export function hba1cText(band: Hba1cBand): string {
  return band === "lt7" ? "<7%" : band === "9+" ? "≥9%" : "7–8.9%";
}

export function klText(kl: KlGrade | KlBand): string {
  return typeof kl === "number" ? String(kl) : kl.replace("-", "–");
}

const AGE_ORDER: readonly string[] = AGE_BANDS;
const WIDE_OF: Record<WideAgeBand, readonly AgeBand[]> = {
  "18-39": ["18-29", "30-39"],
  "40-59": ["40-49", "50-59"],
  "60+": ["60-69", "70+"],
};
const isWide = (b: string): b is WideAgeBand => b in WIDE_OF;

/** Neighbouring bands in an ordered list count half. */
const ordered = (list: readonly string[], a: string, b: string): number => {
  if (a === b) return 1;
  const d = Math.abs(list.indexOf(a) - list.indexOf(b));
  return list.includes(a) && list.includes(b) && d === 1 ? 0.5 : 0;
};

/**
 * How well one shown value matches hers: 1 equal; 0.75 hers lies inside a generalised value (60+, one side,
 * KL 3–4); 0.5 next to it (the next band or grade, the other single side); else 0. Null when either side
 * doesn't know it: an unknown never counts for or against.
 */
export function featureMatch(her: Features, shown: ShownFeatures, name: FeatureName): number | null {
  const h = her[name];
  const s = shown[name];
  if (h === null || s === null) return null;
  switch (name) {
    case "ageBand": {
      const hb = h as AgeBand;
      const sb = s as AgeBand | WideAgeBand;
      if (isWide(sb)) return WIDE_OF[sb].includes(hb) ? 0.75 : 0;
      return ordered(AGE_ORDER.slice(1), hb, sb);
    }
    case "side": {
      if (h === s) return 1;
      if (s === "one") return h === "both" ? 0 : 0.75;
      return h !== "both" && s !== "both" ? 0.5 : 0;
    }
    case "kl": {
      const hk = h as KlGrade;
      if (typeof s === "string") return klBand(hk) === s ? 0.75 : 0;
      const sk = s as KlGrade;
      return hk === sk ? 1 : Math.abs(hk - sk) === 1 ? 0.5 : 0;
    }
    case "bmiBand":
      return ordered(BMI_BANDS, h as string, s as string);
    case "hba1cBand":
      return ordered(HBA1C_BANDS, h as string, s as string);
    default:
      return h === s ? 1 : 0;
  }
}

/**
 * Weighted similarity, 0–100, over the features known on both sides; 0 when none are. It is given a case's
 * shown (masked) fields only, so nothing masked leaks into which cases are similar or into the %.
 */
export function similarity(her: Features, shown: ShownFeatures): number {
  let got = 0;
  let total = 0;
  for (const name of FEATURE_NAMES) {
    const m = featureMatch(her, shown, name);
    if (m === null) continue;
    got += WEIGHTS[name] * m;
    total += WEIGHTS[name];
  }
  return total ? (got / total) * 100 : 0;
}
