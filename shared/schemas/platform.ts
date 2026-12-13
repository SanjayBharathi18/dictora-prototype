import { z } from "zod";
import { LangCode } from "./api.ts";
import { DiagnosisItem, Plan, RxForm, RxTiming } from "./note.ts";

/**
 * Shapes of the patient-first platform: hospitals and doctors, phone accounts and the
 * profiles they reach, the record timeline and today's doses. One schema per shape; the API
 * returns exactly these.
 */

export const Hospital = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.string(),
  ownership: z.enum(["private", "public"]),
  address: z.string().nullable(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  pincode: z.string().nullable(),
  phone: z.string().nullable(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  department: z.string().nullable(),
  /** PM-JAY facts for this (fictional) hospital: empanelled specialities, pilot flag, desk. The cover feature reads it. */
  pmjay: z.record(z.string(), z.unknown()),
  /** Fictional and labelled so. */
  demo: z.boolean(),
});
export type Hospital = z.infer<typeof Hospital>;

export const Doctor = z.object({
  id: z.string(),
  hospitalId: z.string(),
  name: z.string(),
  qualification: z.string().nullable(),
  specialty: z.string().nullable(),
  regNo: z.string().nullable(),
  languages: z.array(z.string()),
  demo: z.boolean(),
});
export type Doctor = z.infer<typeof Doctor>;

/** One row of `GET /api/doctors` (the demo sign-in list). */
export const DoctorListItem = z.object({
  id: z.string(),
  name: z.string(),
  specialty: z.string().nullable(),
  hospitalId: z.string(),
  hospitalName: z.string(),
});
export type DoctorListItem = z.infer<typeof DoctorListItem>;

export const DoctorSignIn = z.object({ doctorId: z.string().min(1).max(64) });

/** `POST /api/auth/otp`. The number is normalised on the server (`normalizePhone`). */
export const OtpRequest = z.object({ phone: z.string().min(1).max(24) });

/** `POST /api/auth/verify`. A code that isn't 6 digits is a wrong try, not a bad request. */
export const OtpVerify = z.object({ phone: z.string().min(1).max(24), code: z.string().min(1).max(12) });

/** A phone account as the app sees it: never the full number. */
export const Account = z.object({
  id: z.string(),
  /** "98xxxxxx21" */
  phoneMasked: z.string(),
  /** The account's own interface language; null = each profile's language. */
  uiLanguage: LangCode.nullable(),
});
export type Account = z.infer<typeof Account>;

export const Role = z.enum(["self", "family"]);
export type Role = z.infer<typeof Role>;

/** A patient an account can open: her own (`self`) or a family member's (`family`). */
export const Profile = z.object({
  patientId: z.string(),
  name: z.string(),
  firstName: z.string(),
  ageYears: z.number().nullable(),
  sex: z.enum(["M", "F", "O"]).nullable(),
  /** Her language: what the app speaks to her, and her visit instructions. */
  language: LangCode,
  role: Role,
  /** For `family`: how the account holder is related to her, e.g. "son". */
  relation: z.string().nullable(),
});
export type Profile = z.infer<typeof Profile>;

/** `GET /api/me`, and the reply of a successful `POST /api/auth/verify`. */
export const Me = z.object({ account: Account, profiles: z.array(Profile) });
export type Me = z.infer<typeof Me>;

/** `POST /api/me/patients`: she registers herself. Her phone is the account's. */
export const NewProfile = z.object({
  name: z.string().trim().min(1).max(120),
  ageYears: z.number().int().min(0).max(130).nullable(),
  sex: z.enum(["M", "F", "O"]).nullable(),
  preferredLanguage: LangCode,
});

/** `PATCH /api/me`: the account's own interface language, or null to follow each profile's. */
export const MePatch = z.object({ uiLanguage: LangCode.nullable() });

/** `PATCH /api/me/patients/:pid`: her language. */
export const ProfilePatch = z.object({ preferredLanguage: LangCode });

/** `PATCH /api/me/patients/:pid/visits/:vid` and `.../items/:iid`. */
export const HiddenPatch = z.object({ hidden: z.boolean() });

/**
 * The only source labels. The text comes from `sourceLabel()` in
 * `shared/record/provenance.ts`, so a label reads the same everywhere.
 */
export const SourceKey = z.enum([
  "doctor_confirmed",
  "transcript",
  "patient_recording",
  "ai_read_upload",
  "abha_demo",
  "guest_note",
]);
export type SourceKey = z.infer<typeof SourceKey>;

export const SourceLabel = z.object({ key: SourceKey, text: z.string() });
export type SourceLabel = z.infer<typeof SourceLabel>;

/** The kinds of `record_item`. */
export const RecordItemKind = z.enum(["upload", "recording", "abha", "guest_note"]);
export type RecordItemKind = z.infer<typeof RecordItemKind>;

/** One line of her record timeline: a confirmed visit at any hospital, or a record item. */
export const TimelineEntry = z.object({
  type: z.enum(["visit", "item"]),
  id: z.string(),
  /** YYYY-MM-DD; an item may have no date. */
  date: z.string().nullable(),
  /** Visits: the diagnoses as the doctor wrote them (else the complaint). Items: their title. */
  title: z.string(),
  hospital: z.string().nullable(),
  doctor: z.string().nullable(),
  label: SourceLabel,
  /** Visits: the medicines, as written. Items: the start of their text. */
  summary: z.string(),
  /** Hidden from doctors she shares with; still in her own timeline. */
  hidden: z.boolean(),
  demo: z.boolean(),
  /** Visits: the diagnoses, as written. Items: []. */
  diagnoses: z.array(z.string()),
  /** Visits: how many medicines. Items: 0. */
  rxCount: z.number(),
  /** Items: what kind. Visits: null. */
  kind: RecordItemKind.nullable(),
});
export type TimelineEntry = z.infer<typeof TimelineEntry>;

/** `GET /api/me/patients/:pid/record`. */
export const RecordResponse = z.object({ profile: Profile, entries: z.array(TimelineEntry) });
export type RecordResponse = z.infer<typeof RecordResponse>;

/** One stored line of the visit's conversation: the original words and the English. */
export const TranscriptLine = z.object({
  speaker: z.string(),
  /** A companion's relation to the patient, as heard ("Father"); absent for everyone else. */
  label: z.string().nullish(),
  lang: z.string(),
  text: z.string(),
  english: z.string().nullable(),
  at: z.string(),
});
export type TranscriptLine = z.infer<typeof TranscriptLine>;

/** `GET /api/me/patients/:pid/visits/:vid`: one confirmed visit, as her doctor confirmed it. */
export const PatientVisit = z.object({
  id: z.string(),
  patientId: z.string(),
  date: z.string(),
  hospital: Hospital.nullable(),
  doctor: Doctor.nullable(),
  label: SourceLabel,
  hidden: z.boolean(),
  demo: z.boolean(),
  chiefComplaint: z.string().nullable(),
  diagnosis: z.array(DiagnosisItem),
  plan: Plan,
  transcript: z.array(TranscriptLine),
  transcriptLabel: SourceLabel,
});
export type PatientVisit = z.infer<typeof PatientVisit>;

/** `POST /api/me/patients/:pid/family`: a recorded yes, in her language, comes first. */
export const FamilyInvite = z.object({
  phone: z.string().min(1).max(24),
  relation: z.string().trim().min(1).max(40),
  consent: z.object({
    given: z.boolean(),
    method: z.enum(["voice", "tap"]),
    transcript: z.string().max(500).nullable(),
    language: LangCode,
  }),
});
export type FamilyInvite = z.infer<typeof FamilyInvite>;

/** One family member who can open her profile (`GET /api/me/patients/:pid/family`). */
export const FamilyMember = z.object({
  accountId: z.string(),
  phoneMasked: z.string(),
  relation: z.string().nullable(),
  since: z.string(),
});
export type FamilyMember = z.infer<typeof FamilyMember>;

export const DoseStatus = z.enum(["due", "missed", "upcoming", "taken", "not_taken"]);
export type DoseStatus = z.infer<typeof DoseStatus>;

/** One dose today, from a confirmed prescription. `dueAt` is IST, e.g. 2026-12-10T20:00:00+05:30. */
export const Dose = z.object({
  visitId: z.string(),
  rxItemId: z.string(),
  /** As the doctor wrote it (the generic, else the name said). */
  medicine: z.string(),
  dose: z.string().nullable(),
  timing: RxTiming.nullable(),
  dueAt: z.string(),
  status: DoseStatus,
  strength: z.string().nullable(),
  form: RxForm.nullable(),
  /** Which day of the course today is, when the doctor said how long ("for 14 days" → day 3 of 14); else none. */
  course: z
    .object({ day: z.number().int().positive(), days: z.number().int().positive() })
    .nullable()
    .optional(),
});
export type Dose = z.infer<typeof Dose>;

/** A follow-up a doctor asked for, due within the next 7 days. */
export const FollowUpDue = z.object({
  visitId: z.string(),
  /** YYYY-MM-DD */
  date: z.string(),
  condition: z.string().nullable(),
  doctor: z.string().nullable(),
  hospital: z.string().nullable(),
});
export type FollowUpDue = z.infer<typeof FollowUpDue>;

/** `GET /api/me/patients/:pid/today?now=` (`now` is honoured in demo mode only, for tests and the journey). */
export const Today = z.object({
  now: z.string(),
  doses: z.array(Dose),
  followUps: z.array(FollowUpDue),
});
export type Today = z.infer<typeof Today>;

export const CheckinAnswer = z.enum(["taken", "not_taken", "unsure"]);
export type CheckinAnswer = z.infer<typeof CheckinAnswer>;

/** `POST /api/me/patients/:pid/checkins`: her yes or no to "Did you take it?" */
export const CheckinInput = z.object({
  visitId: z.string().min(1).max(64),
  rxItemId: z.string().min(1).max(64),
  dueAt: z.iso.datetime({ offset: true }),
  answer: CheckinAnswer,
  method: z.enum(["voice", "tap"]),
});
export type CheckinInput = z.infer<typeof CheckinInput>;
