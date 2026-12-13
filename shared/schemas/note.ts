import { z } from "zod";

export const Provenance = z.enum(["ai", "rules", "scripted", "intake", "doctor"]);
export type Provenance = z.infer<typeof Provenance>;

const FlagKind = z.enum([
  "missing_field",
  "sound_alike",
  "not_in_formulary",
  "low_confidence",
  "allergy",
  "duplicate",
  "untranslated",
]);
type FlagKind = z.infer<typeof FlagKind>;

export const Flag = z.object({
  kind: FlagKind,
  field: z.string().nullable(),
  message: z.string(),
  severity: z.enum(["amber", "red"]),
  options: z.array(z.string()).default([]),
  /** What exactly was flagged (kind, field, drug, allergen); overrides are matched on it. */
  key: z.string().optional(),
});
export type Flag = z.infer<typeof Flag>;

export const Override = z.object({
  kind: FlagKind,
  field: z.string().nullable(),
  reason: z.string(),
  /** The flag key this override was given for. `null` (old notes) never silences an allergy flag. */
  value: z.string().nullable().default(null),
});
export type Override = z.infer<typeof Override>;

const base = {
  id: z.string(),
  sourceText: z.string().min(1),
  provenance: Provenance,
  flags: z.array(Flag).default([]),
};

export const QaItem = z.object({
  ...base,
  question: z.string(),
  answer: z.string(),
  originalText: z.string(),
  originalLang: z.string(),
  speakerInferred: z.boolean(),
});
export type QaItem = z.infer<typeof QaItem>;

/** One cleaned-up turn of the doctor–patient conversation, in English. */
export const ConversationTurn = z.object({
  ...base,
  /** "companion": someone with the patient who spoke (a parent, a spouse, an attendant). */
  speaker: z.enum(["doctor", "patient", "companion"]),
  /** A companion's relation to the patient ("Father"); absent or null for the doctor and the patient. */
  label: z.string().nullish(),
  english: z.string(),
  original: z.string(),
  originalLang: z.string(),
});
export type ConversationTurn = z.infer<typeof ConversationTurn>;

export const Vitals = z.object({
  bpSystolic: z.number().int().nullable(),
  bpDiastolic: z.number().int().nullable(),
  pulse: z.number().int().nullable(),
  tempValue: z.number().nullable(),
  tempUnit: z.enum(["F", "C"]).nullable(),
  spo2: z.number().int().nullable(),
  respRate: z.number().int().nullable(),
  weightKg: z.number().nullable(),
  heightCm: z.number().nullable(),
  sugarMgDl: z.number().nullable(),
  sugarType: z.enum(["random", "fasting", "pp"]).nullable(),
});
export type Vitals = z.infer<typeof Vitals>;

export const ExamSystem = z.enum([
  "General",
  "ENT",
  "Throat",
  "Chest",
  "CVS",
  "Abdomen",
  "CNS",
  "Skin",
  "Musculoskeletal",
  "Eye",
  "Other",
]);
export const ExamFinding = z.object({ ...base, system: ExamSystem, finding: z.string() });
export type ExamFinding = z.infer<typeof ExamFinding>;

export const DiagnosisKind = z.enum(["provisional", "differential", "rule_out", "final"]);
export const DiagnosisItem = z.object({ ...base, text: z.string(), kind: DiagnosisKind });
export type DiagnosisItem = z.infer<typeof DiagnosisItem>;

export const RxForm = z.enum([
  "tablet",
  "capsule",
  "syrup",
  "suspension",
  "injection",
  "drops",
  "ointment",
  "cream",
  "inhaler",
  "sachet",
  "gel",
  "gargle",
  "other",
]);
export type RxForm = z.infer<typeof RxForm>;
export const RxFrequency = z.enum([
  "OD",
  "BD",
  "TDS",
  "QID",
  "HS",
  "SOS",
  "STAT",
  "Q4H",
  "Q6H",
  "Q8H",
  "WEEKLY",
  "OTHER",
]);
export type RxFrequency = z.infer<typeof RxFrequency>;
export const RxTiming = z.enum(["after_food", "before_food", "with_food", "empty_stomach", "bedtime", "any"]);
export type RxTiming = z.infer<typeof RxTiming>;
export const RxRoute = z.enum([
  "oral",
  "IM",
  "IV",
  "SC",
  "topical",
  "inhalation",
  "eye",
  "ear",
  "nasal",
  "PR",
  "SL",
  "other",
]);
export const DurationUnit = z.enum(["days", "weeks", "months"]);
export type DurationUnit = z.infer<typeof DurationUnit>;

export const RxItem = z.object({
  ...base,
  drugSpoken: z.string(),
  generic: z.string().nullable(),
  brand: z.string().nullable(),
  formularyId: z.string().nullable(),
  form: RxForm.nullable(),
  strength: z.string().nullable(),
  dose: z.string().nullable(),
  frequency: RxFrequency.nullable(),
  pattern: z.string().nullable(),
  timing: RxTiming.nullable(),
  route: RxRoute.nullable(),
  durationValue: z.number().nullable(),
  durationUnit: DurationUnit.nullable(),
  instructions: z.string().nullable(),
  readBack: z.enum(["pending", "confirmed", "skipped"]).default("pending"),
  overrides: z.array(Override).default([]),
});
export type RxItem = z.infer<typeof RxItem>;

export const InvCategory = z.enum(["lab", "imaging", "cardiac", "other"]);
export const Investigation = z.object({
  ...base,
  name: z.string(),
  category: InvCategory,
  specifics: z.string().nullable(),
  urgency: z.enum(["routine", "urgent"]),
});
export type Investigation = z.infer<typeof Investigation>;

export const NursingType = z.enum([
  "injection",
  "nebulization",
  "dressing",
  "iv_fluid",
  "vitals_check",
  "ecg",
  "sample_collection",
  "oxygen",
  "other",
]);
export const NursingOrder = z.object({
  ...base,
  type: NursingType,
  details: z.string(),
  drug: z.string().nullable(),
  dose: z.string().nullable(),
  route: z.string().nullable(),
  when: z.string().nullable(),
});
export type NursingOrder = z.infer<typeof NursingOrder>;

export const AdviceItem = z.object({ ...base, text: z.string() });
export type AdviceItem = z.infer<typeof AdviceItem>;
export const FollowUp = z.object({
  ...base,
  afterValue: z.number().nullable(),
  afterUnit: DurationUnit.nullable(),
  condition: z.string().nullable(),
});
export type FollowUp = z.infer<typeof FollowUp>;
export const Referral = z.object({ ...base, to: z.string(), reason: z.string().nullable() });
export type Referral = z.infer<typeof Referral>;

export const Plan = z.object({
  rx: z.array(RxItem),
  investigations: z.array(Investigation),
  nursing: z.array(NursingOrder),
  advice: z.array(AdviceItem),
  followUp: FollowUp.nullable(),
  referral: Referral.nullable(),
});
export type Plan = z.infer<typeof Plan>;

export const Mentioned = z.object({
  allergies: z.array(z.string()),
  currentMeds: z.array(z.string()),
  chronic: z.array(z.string()),
});
export type Mentioned = z.infer<typeof Mentioned>;

export const ConsultationNote = z.object({
  chiefComplaint: z.string().nullable(),
  conversation: z.array(ConversationTurn).default([]),
  qa: z.array(QaItem),
  findings: z.object({
    vitals: Vitals,
    vitalsProvenance: Provenance.nullable().default(null),
    exam: z.array(ExamFinding),
    notes: z.string().nullable(),
  }),
  diagnosis: z.array(DiagnosisItem),
  plan: Plan,
  mentioned: Mentioned,
  patientInstructions: z.record(z.string(), z.string()).default({}),
  readBackSkipped: z.boolean().default(false),
});
export type ConsultationNote = z.infer<typeof ConsultationNote>;

function emptyVitals(): Vitals {
  return {
    bpSystolic: null,
    bpDiastolic: null,
    pulse: null,
    tempValue: null,
    tempUnit: null,
    spo2: null,
    respRate: null,
    weightKg: null,
    heightCm: null,
    sugarMgDl: null,
    sugarType: null,
  };
}

export function emptyNote(): ConsultationNote {
  return {
    chiefComplaint: null,
    conversation: [],
    qa: [],
    findings: { vitals: emptyVitals(), vitalsProvenance: null, exam: [], notes: null },
    diagnosis: [],
    plan: { rx: [], investigations: [], nursing: [], advice: [], followUp: null, referral: null },
    mentioned: { allergies: [], currentMeds: [], chronic: [] },
    patientInstructions: {},
    readBackSkipped: false,
  };
}
