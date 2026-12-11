import { z } from "zod";
import { LangCode } from "./api.ts";
import { SourceLabel } from "./platform.ts";
import { AGE_BANDS, BMI_BANDS, HBA1C_BANDS, KL_BANDS, SEXES, WIDE_AGE_BANDS } from "../similar/similarity.ts";

/**
 * Shapes of P5 · patients like this one (CH-15): the stored progress of a past case, the patient routes'
 * input, and `SimilarResult`, which both `GET /api/me/patients/:pid/similar` and the doctor panel
 * (`similarPanel`) return. Codes and phrase keys only: each view renders them in its own language.
 */

export const ProcedureCode = z.enum(["tkr", "thr"]);

/** The fixed intervals after surgery [P5.3]. */
export const Interval = z.enum(["2w", "6w", "3m", "1y"]);
export type Interval = z.infer<typeof Interval>;

/** The standard scale (p5-privacy-law.md §1: a standard scale at fixed intervals, no narrative). */
export const Walking = z.enum(["walker", "stick", "unaided"]);
export type Walking = z.infer<typeof Walking>;
export const Pain = z.enum(["severe", "moderate", "mild", "none"]);
export type Pain = z.infer<typeof Pain>;
export const Stairs = z.enum(["unable", "with_help", "independent"]);
export type Stairs = z.infer<typeof Stairs>;
export const Daily = z.enum(["needs_help", "some_help", "independent"]);
export type Daily = z.infer<typeof Daily>;

export const ProgressPoint = z.object({
  at: Interval,
  walking: Walking.nullable(),
  pain: Pain.nullable(),
  stairs: Stairs.nullable(),
  daily: Daily.nullable(),
});
export type ProgressPoint = z.infer<typeof ProgressPoint>;

/** A Kellgren-Lawrence grade, 0 to 4. */
const KlGrade = z.literal([0, 1, 2, 3, 4]);

/** `outcome_case.features_json`: the case's coded clinical picture besides its own columns. */
export const CaseFeaturesJson = z.object({
  kl: KlGrade.nullable().default(null),
  diabetes: z.boolean().nullable().default(null),
  hypertension: z.boolean().nullable().default(null),
  bmiBand: z.enum(BMI_BANDS).nullable().default(null),
  hba1cBand: z.enum(HBA1C_BANDS).nullable().default(null),
});

/** `GET /api/me/patients/:pid/similar?procedure=&hospitalId=&lang=`. */
export const SimilarQuery = z.object({
  procedure: ProcedureCode.optional(),
  hospitalId: z.string().min(1).max(64).optional(),
  lang: LangCode.optional(),
});

/** `POST /api/me/patients/:pid/similar/notice`: her answer to the one-time notice (C4). */
export const P5NoticeInput = z.object({
  answer: z.enum(["yes", "no"]),
  method: z.enum(["voice", "tap"]),
  /** What the microphone heard, as said; null for a tap. Stored with her answer, never logged. */
  heard: z.string().max(500).nullable(),
  language: LangCode,
});
export type P5NoticeInput = z.infer<typeof P5NoticeInput>;

/** A fixed phrase: a `p5.*` key and its values. A value that is itself a `p5.*` key is translated too. */
export const Phrase = z.object({
  key: z.string(),
  vars: z.record(z.string(), z.union([z.string(), z.number()])),
});
export type Phrase = z.infer<typeof Phrase>;

/** A count shown in a summary; small cells (1–4) and small remainders are banded (R3.3). */
export const MaskedCount = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("exact"), x: z.number() }),
  z.object({ kind: z.literal("fewer"), k: z.number() }),
  z.object({ kind: z.literal("most"), m: z.number() }),
  z.object({ kind: z.literal("all") }),
  z.object({ kind: z.literal("none") }),
]);
export type MaskedCount = z.infer<typeof MaskedCount>;

export const Summary = z.object({
  /** How many similar patients (always ≥ k). */
  n: z.number(),
  /** Walked with a stick or better by 6 weeks. */
  measure: z.literal("walk_stick_6w"),
  count: MaskedCount,
});
export type Summary = z.infer<typeof Summary>;

/** Time since surgery, in buckets only; "6m+" after masking merged them. */
export const Since = z.enum(["6m", "1y", "6m+"]);
export type Since = z.infer<typeof Since>;

const KlShown = z.union([KlGrade, z.enum(KL_BANDS)]);

/** A past case's fields as shown: generalised or not shown (null) by masking. */
export const ShownFeaturesSchema = z.object({
  ageBand: z.union([z.enum(AGE_BANDS), z.enum(WIDE_AGE_BANDS)]).nullable(),
  sex: z.enum(SEXES).nullable(),
  dxGroup: z.string().nullable(),
  side: z.enum(["right", "left", "both", "one"]).nullable(),
  kl: KlShown.nullable(),
  diabetes: z.boolean().nullable(),
  hypertension: z.boolean().nullable(),
  bmiBand: z.enum(BMI_BANDS).nullable(),
  hba1cBand: z.enum(HBA1C_BANDS).nullable(),
});

/** One similar past patient, de-identified: no id, date, name, doctor or free text (C20). */
export const ShownCase = z.object({
  /** 1, 2, 3 … in this reply only. */
  n: z.number(),
  /** Rounded to the nearest 5, from the shown fields only; at least the threshold (80). */
  similarity: z.number(),
  features: ShownFeaturesSchema,
  since: Since,
  progress: z.array(ProgressPoint),
  matches: z.array(Phrase),
  differs: z.array(Phrase),
});
export type ShownCase = z.infer<typeof ShownCase>;

export const FeatureKey = z.enum([
  "ageBand",
  "sex",
  "dxGroup",
  "side",
  "kl",
  "diabetes",
  "hypertension",
  "bmiBand",
  "hba1cBand",
]);

/** One of her compared details, with where it came from (C19); `source` is null when it isn't in the record. */
export const FeatureRow = z.object({
  feature: FeatureKey,
  value: z.union([z.string(), z.number(), z.boolean()]).nullable(),
  /** The value as a phrase (explain.ts describe); null when it isn't in the record. */
  phrase: Phrase.nullable(),
  source: z
    .object({
      kind: z.enum(["profile", "record"]),
      label: SourceLabel.nullable(),
      /** The words of her record it was read from. */
      quote: z.string().nullable(),
    })
    .nullable(),
});
export type FeatureRow = z.infer<typeof FeatureRow>;

export const P5Status = z.enum([
  "ok",
  "notice_required",
  "notice_pending",
  "declined",
  "no_procedure",
  "no_hospital",
  "too_few",
  "excluded",
]);
export type P5Status = z.infer<typeof P5Status>;

export const SimilarResult = z.object({
  status: P5Status,
  audience: z.enum(["doctor", "patient"]),
  /** `summary` when `P5_PATIENT_VIEW=summary` hides the cases from the patient (R5.2). */
  view: z.enum(["cases", "summary"]),
  k: z.number(),
  procedure: z
    .object({
      id: ProcedureCode,
      side: z.enum(["right", "left", "both"]).nullable(),
      /** The doctor's choice on the panel, or planned in her notes. */
      from: z.enum(["doctor", "record"]),
      sourceText: z.string().nullable(),
      label: SourceLabel.nullable(),
    })
    .nullable(),
  /** What may be picked: her planned procedures (patient), or the curated list (doctor). */
  procedures: z.array(z.object({ id: ProcedureCode, planned: z.boolean() })),
  hospital: z
    .object({
      id: z.string(),
      name: z.string(),
      demo: z.boolean(),
      from: z.enum(["doctor", "chosen", "planning_visit", "has_cases"]),
    })
    .nullable(),
  /** Hospitals she may switch to: the planning visit's and those with cases (names only). */
  hospitals: z.array(z.object({ id: z.string(), name: z.string() })),
  notice: z.object({ version: z.number(), answer: z.enum(["yes", "no"]).nullable() }),
  features: z.array(FeatureRow),
  summary: Summary.nullable(),
  cases: z.array(ShownCase),
  someHidden: z.boolean(),
  labels: z.object({ demo: z.boolean(), deidentified: z.literal(true) }),
});
export type SimilarResult = z.infer<typeof SimilarResult>;
