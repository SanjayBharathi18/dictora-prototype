import { z } from "zod";
import {
  DiagnosisKind,
  DurationUnit,
  ExamSystem,
  InvCategory,
  NursingType,
  RxForm,
  RxFrequency,
  RxRoute,
  RxTiming,
} from "./note.ts";

const src = { sourceText: z.string() };

export const LlmQa = z.object({
  chiefComplaint: z.string().nullable(),
  items: z.array(
    z.object({
      ...src,
      question: z.string(),
      answer: z.string(),
      originalText: z.string(),
      originalLang: z.string(),
      speakerInferred: z.boolean(),
      lowConfidenceTerms: z.array(z.string()),
    }),
  ),
  turns: z.array(
    z.object({
      ...src,
      speaker: z.enum(["doctor", "patient", "companion"]),
      /** A companion's relation to the patient ("Father"); left out or null for the doctor and the patient. */
      label: z.string().nullish(),
      english: z.string(),
      original: z.string(),
      originalLang: z.string(),
    }),
  ),
  mentioned: z.object({
    allergies: z.array(z.string()),
    currentMeds: z.array(z.string()),
    chronic: z.array(z.string()),
  }),
});
export type LlmQa = z.infer<typeof LlmQa>;

export const LlmFindings = z.object({
  vitals: z.object({
    bpSystolic: z.number().nullable(),
    bpDiastolic: z.number().nullable(),
    pulse: z.number().nullable(),
    tempValue: z.number().nullable(),
    tempUnit: z.enum(["F", "C"]).nullable(),
    spo2: z.number().nullable(),
    respRate: z.number().nullable(),
    weightKg: z.number().nullable(),
    heightCm: z.number().nullable(),
    sugarMgDl: z.number().nullable(),
    sugarType: z.enum(["random", "fasting", "pp"]).nullable(),
  }),
  exam: z.array(z.object({ ...src, system: ExamSystem, finding: z.string() })),
  notes: z.string().nullable(),
});
export type LlmFindings = z.infer<typeof LlmFindings>;

export const LlmDiagnosis = z.object({
  items: z.array(z.object({ ...src, text: z.string(), kind: DiagnosisKind })),
});
export type LlmDiagnosis = z.infer<typeof LlmDiagnosis>;

export const LlmRx = z.object({
  ...src,
  drugSpoken: z.string(),
  generic: z.string().nullable(),
  brand: z.string().nullable(),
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
});
export type LlmRx = z.infer<typeof LlmRx>;

export const LlmPlan = z.object({
  rx: z.array(LlmRx),
  investigations: z.array(
    z.object({
      ...src,
      name: z.string(),
      category: InvCategory,
      specifics: z.string().nullable(),
      urgency: z.enum(["routine", "urgent"]),
    }),
  ),
  nursing: z.array(
    z.object({
      ...src,
      type: NursingType,
      details: z.string(),
      drug: z.string().nullable(),
      dose: z.string().nullable(),
      route: z.string().nullable(),
      when: z.string().nullable(),
    }),
  ),
  advice: z.array(z.object({ ...src, text: z.string() })),
  followUp: z
    .object({
      ...src,
      afterValue: z.number().nullable(),
      afterUnit: DurationUnit.nullable(),
      condition: z.string().nullable(),
    })
    .nullable(),
  referral: z.object({ ...src, to: z.string(), reason: z.string().nullable() }).nullable(),
});
export type LlmPlan = z.infer<typeof LlmPlan>;

export const LlmQuickAdd = z.object({
  tokenNo: z.number().nullable(),
  name: z.string().nullable(),
  ageYears: z.number().nullable(),
  sex: z.enum(["M", "F", "O"]).nullable(),
  phone: z.string().nullable(),
  abha: z.string().nullable(),
  language: z.string().nullable(),
});
export type LlmQuickAdd = z.infer<typeof LlmQuickAdd>;

export const LlmInstructions = z.object({ text: z.string() });

export const StageName = z.enum(["qa", "findings", "diagnosis", "plan"]);
export type StageName = z.infer<typeof StageName>;
