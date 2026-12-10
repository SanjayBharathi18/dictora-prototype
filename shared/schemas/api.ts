import { z } from "zod";
import { ConsultationNote, Override, Provenance } from "./note.ts";
import { StageName } from "./llm.ts";

export const LangCode = z.enum(["hi-IN", "kn-IN", "ta-IN", "te-IN", "bn-IN", "mr-IN", "en-IN"]);
export type LangCode = z.infer<typeof LangCode>;

export const Patient = z.object({
  id: z.string(),
  mrn: z.string(),
  name: z.string(),
  ageYears: z.number().nullable(),
  sex: z.enum(["M", "F", "O"]).nullable(),
  phone: z.string().nullable(),
  abhaNumber: z.string().nullable(),
  preferredLanguage: LangCode,
  allergies: z.array(z.string()),
  chronic: z.array(z.string()),
});
export type Patient = z.infer<typeof Patient>;

const PatientFields = z.object({
  name: z.string().trim().min(1).max(120),
  ageYears: z.number().int().min(0).max(130).nullable(),
  sex: z.enum(["M", "F", "O"]).nullable(),
  phone: z
    .string()
    .regex(/^\d{10}$/)
    .nullable(),
  abhaNumber: z
    .string()
    .regex(/^\d{14}$/)
    .nullable(),
  preferredLanguage: LangCode,
  allergies: z.array(z.string()),
  chronic: z.array(z.string()),
});

export const PatientInput = PatientFields.extend({
  abhaNumber: PatientFields.shape.abhaNumber.default(null),
  preferredLanguage: LangCode.default("hi-IN"),
  allergies: z.array(z.string()).default([]),
  chronic: z.array(z.string()).default([]),
});
export type PatientInput = z.infer<typeof PatientInput>;

/** No defaults here: a PATCH must only change the fields it sends. */
export const PatientPatch = PatientFields.partial();

export const VisitStatus = z.enum(["waiting", "in_consultation", "done", "no_show"]);
export type VisitStatus = z.infer<typeof VisitStatus>;

export const Consent = z.object({
  given: z.boolean(),
  method: z.enum(["voice", "tap"]),
  language: z.string(),
  transcript: z.string().nullable(),
  at: z.string(),
});
export type Consent = z.infer<typeof Consent>;

export const Visit = z.object({
  id: z.string(),
  patientId: z.string(),
  visitDate: z.string(),
  tokenNo: z.number(),
  status: VisitStatus,
  arrivedAt: z.string().nullable(),
  startedAt: z.string().nullable(),
  confirmedAt: z.string().nullable(),
  durationSeconds: z.number().nullable(),
  consent: Consent.nullable(),
  shareCode: z.string().nullable(),
  dispensedAt: z.string().nullable(),
  teachBackAt: z.string().nullable(),
  /** The hospital the visit was made at (CH-09); visits from before CH-09 are at `h-default`. */
  hospitalId: z.string(),
  /** Who made the visit: the signed-in doctor, else the env doctor `d-default`; null before CH-09. */
  doctorId: z.string().nullable(),
  /** The patient hid it from doctors she shares with. Her own hospital still sees it. */
  hidden: z.boolean(),
});
export type Visit = z.infer<typeof Visit>;

export const QueueRow = z.object({
  visit: Visit,
  patient: Patient,
  returning: z.boolean(),
});
export type QueueRow = z.infer<typeof QueueRow>;

export const QueueStats = z.object({
  waiting: z.number(),
  inConsultation: z.number(),
  done: z.number(),
  avgConsultSec: z.number().nullable(),
  minutesSavedToday: z.number(),
  aiEditRate: z.number().nullable(),
  wisprDictations: z.number(),
});
export type QueueStats = z.infer<typeof QueueStats>;

export const LastVisit = z.object({
  date: z.string(),
  diagnosis: z.array(z.string()),
  rx: z.array(z.string()),
  rxItems: z.array(z.unknown()),
});
export type LastVisit = z.infer<typeof LastVisit>;

export const PatientSummary = z.object({ patient: Patient, lastVisit: LastVisit.nullable() });
export type PatientSummary = z.infer<typeof PatientSummary>;

export const LookupInput = z.object({
  phone: z.string().nullable().default(null),
  abha: z.string().nullable().default(null),
  name: z.string().nullable().default(null),
  age: z.number().nullable().default(null),
});

export const CreateVisitInput = z.object({
  patientId: z.string(),
  /** Left out: the next free token today at the doctor's hospital (CH-09). */
  tokenNo: z.number().int().min(1).max(9999).optional(),
});

export const ConsentInput = Consent.omit({ at: true });

export const SegmentInput = z.object({
  stage: z.string(),
  speaker: z.enum(["doctor", "patient", "unknown"]),
  lang: z.string(),
  text: z.string().min(1).max(4000),
  /** The speech service's English for words said in another language (BUG-022). */
  english: z.string().max(4000).nullish(),
  source: z.enum(["webspeech", "wispr", "typed", "scripted", "cloud"]),
  confidence: z.number().nullable(),
  at: z.string(),
});
export type SegmentInput = z.infer<typeof SegmentInput>;

/** A stored transcript line, as `GET /visits/:id/segments` returns it (oldest first). */
export type SegmentOut = Pick<SegmentInput, "speaker" | "lang" | "text" | "source" | "at"> & {
  english: string | null;
};

export const NotePut = z.object({ note: ConsultationNote, version: z.number().int() });

export const StructureInput = z.object({
  visitId: z.string(),
  stage: StageName,
  text: z.string().min(1).max(20000),
  scripted: z.boolean().default(false),
  source: z.enum(["webspeech", "wispr", "typed", "scripted", "cloud"]).default("typed"),
});
export type StructureInput = z.infer<typeof StructureInput>;

export const QuickAddInput = z.object({
  text: z.string().min(1).max(500),
  scripted: z.boolean().default(false),
});

export const InstructionsInput = z.object({ visitId: z.string(), language: LangCode });

export const ConfirmInput = z.object({
  overrides: z
    .array(
      z.object({ itemId: z.string(), override: Override }).refine(
        // An allergy warning is only overridden with a real reason (BUG-070).
        (o) => o.override.kind !== "allergy" || o.override.reason.trim().length >= 3,
        {
          message: "An allergy override needs a reason of at least 3 characters.",
          path: ["override", "reason"],
        },
      ),
    )
    .default([]),
  /** The note version the doctor last saw; when given and stale, confirm answers 409 (BUG-091). */
  version: z.number().int().optional(),
});

export const AuditInput = z.object({
  type: z.enum([
    "edit",
    "delete",
    "readback_yes",
    "readback_no",
    "readback_skip",
    "override",
    "print",
    "play_patient",
    "dictation",
    "command",
    "send_rx",
  ]),
  payload: z.record(z.string(), z.unknown()).default({}),
});

export const AppConfig = z.object({
  llmMode: z.enum(["live", "rules", "scripted"]),
  sttProvider: z.enum(["cloud", "browser"]),
  tts: z.boolean(),
  defaultPatientLanguage: LangCode,
  demo: z.boolean(),
  /** Public deployment shared by many people: demo reset needs the admin code (BUG-064). */
  hosted: z.boolean(),
  /** PUBLIC_URL or https://RAILWAY_PUBLIC_DOMAIN; null when not hosted (BUG-042). */
  publicUrl: z.string().nullable(),
  /** The signed-in doctor's hospital when a doctor is signed in (CH-09), else the env clinic. */
  clinic: z.object({ name: z.string(), address: z.string(), phone: z.string(), department: z.string() }),
  /** The signed-in doctor when there is one, else the env doctor. */
  doctor: z.object({ name: z.string(), qualification: z.string(), regNo: z.string(), specialty: z.string() }),
  signedInDoctor: z
    .object({ id: z.string(), name: z.string(), hospitalId: z.string(), hospitalName: z.string() })
    .nullable(),
});
export type AppConfig = z.infer<typeof AppConfig>;
export type SignedInDoctor = NonNullable<AppConfig["signedInDoctor"]>;

/** What `POST /api/demo/tour` returns: the demo patient and a free token for today. */
export type TourStart = { patient: Patient; tokenNo: number };

export type StageMode = "live" | "rules" | "scripted";
export type ProvenanceT = z.infer<typeof Provenance>;
