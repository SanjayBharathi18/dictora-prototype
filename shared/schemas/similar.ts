import { z } from "zod";
import { SourceLabel } from "./platform.ts";
import { AGE_BANDS, BMI_BANDS, HBA1C_BANDS, KL_BANDS, SEXES, WIDE_AGE_BANDS } from "../similar/similarity.ts";

/**
 * Shapes of P5, patients like this one: the stored progress of a past case, and `SimilarResult`,
 * which the doctor's panel gets (`similarPanel`, `GET /api/record-access/:accessId/similar`). Codes and
 * phrase keys only: the panel renders them in English.
 */

const ProcedureCode = z.enum(["tkr", "thr"]);

/** The fixed intervals after surgery. */
export const Interval = z.enum(["2w", "6w", "3m", "1y"]);
export type Interval = z.infer<typeof Interval>;

/** The standard scale (a standard scale at fixed intervals, no narrative). */
const Walking = z.enum(["walker", "stick", "unaided"]);
type Walking = z.infer<typeof Walking>;
const Pain = z.enum(["severe", "moderate", "mild", "none"]);
type Pain = z.infer<typeof Pain>;
const Stairs = z.enum(["unable", "with_help", "independent"]);
type Stairs = z.infer<typeof Stairs>;
const Daily = z.enum(["needs_help", "some_help", "independent"]);
type Daily = z.infer<typeof Daily>;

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

/** A fixed phrase: a `p5.*` key and its values. A value that is itself a `p5.*` key is translated too. */
export const Phrase = z.object({
  key: z.string(),
  vars: z.record(z.string(), z.union([z.string(), z.number()])),
});
export type Phrase = z.infer<typeof Phrase>;

/** A count shown in a summary; small cells (1–4) and small remainders are banded. */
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
const ShownFeaturesSchema = z.object({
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

/** One similar past patient, de-identified: no id, date, name, doctor or free text. */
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

const FeatureKey = z.enum([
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

/** One of her compared details, with where it came from; `source` is null when it isn't in the record. */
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

/** `declined`: she said no to the one-time notice her app used to ask, and that answer still stands. */
const P5Status = z.enum(["ok", "declined", "no_procedure", "no_hospital", "too_few", "excluded"]);
type P5Status = z.infer<typeof P5Status>;

export const SimilarResult = z.object({
  status: P5Status,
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
  /** What the doctor may pick: the curated list, each marked when it is planned in her notes. */
  procedures: z.array(z.object({ id: ProcedureCode, planned: z.boolean() })),
  /** The doctor's hospital: past patients are compared within it only. */
  hospital: z.object({ id: z.string(), name: z.string(), demo: z.boolean() }).nullable(),
  features: z.array(FeatureRow),
  summary: Summary.nullable(),
  cases: z.array(ShownCase),
  someHidden: z.boolean(),
  labels: z.object({ demo: z.boolean(), deidentified: z.literal(true) }),
});
export type SimilarResult = z.infer<typeof SimilarResult>;
