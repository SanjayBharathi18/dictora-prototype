import { z } from "zod";
import { LangCode } from "./api.ts";
import { SourceLabel } from "./platform.ts";

/**
 * Shapes of P3, "Is it covered here?" (CH-13): her PM-JAY card, what the routes take and return, the LLM
 * contracts for reading a card and her words, and the answer itself. One schema per shape.
 */

/** Ayushman card (PM-JAY), Ayushman Vay Vandana card (70+), Arogya Karnataka card (AB-ArK), or none. */
export const CoverScheme = z.enum(["pmjay", "vay_vandana", "abark", "none"]);
export type CoverScheme = z.infer<typeof CoverScheme>;

/** How she told us: a photo read by the LLM, what she said, a tap, or the demo card. */
export const CaptureMethod = z.enum(["photo", "voice", "tap", "demo_card"]);
export type CaptureMethod = z.infer<typeof CaptureMethod>;

/** Who read it: the LLM (`live`), the rules, nobody (a tap), or the demo card. */
export const ReadMode = z.enum(["live", "rules", "demo", "none"]);
export type ReadMode = z.infer<typeof ReadMode>;

const AnswerMethod = z.enum(["voice", "tap"]);

/** The last 4 characters of a card number: never more (R2.1). */
const Last4 = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{4}$/);

/** `hospital.pmjay_json`: the hospital's PM-JAY data. Demo data for the fictional hospitals (C9). */
export const HospitalPmjay = z.object({
  /** Specialities it is empanelled for: "orthopaedics", "general_medicine". */
  empanelled: z.array(z.string()).default([]),
  /** One of the four Bengaluru pilot hospitals that need no referral (research §2). */
  pilotNoReferral: z.boolean().default(false),
  /** Where its Arogya Mitra desk is, in English: the desk's draft is in English. */
  desk: z.string().nullable().default(null),
  /** The same, in the languages the hospital gives it; her answers use hers, else `desk` (BUG-184). */
  deskText: z.partialRecord(LangCode, z.string()).optional(),
});
export type HospitalPmjay = z.infer<typeof HospitalPmjay>;

/**
 * One curated package (`pmjay_package`, loaded from `server/cover/pmjay-packages.json`): a rate only
 * where a source gives one (research §3, §6), with that source's tag, link and date.
 */
export const PmjayPackage = z.object({
  id: z.string().min(1),
  /** A procedure in `shared/record/procedures.ts`. */
  procedureId: z.string().min(1),
  scheme: z.string().min(1),
  state: z.string().min(1),
  rateInr: z.number().int().positive().nullable(),
  tag: z.enum(["P", "N"]),
  source: z.string().min(1),
  sourceUrl: z.url(),
  asOf: z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/),
  /** The fact in `shared/cover/pmjay-facts.ts` that states the rate. */
  factId: z.string().min(1),
});
export type PmjayPackage = z.infer<typeof PmjayPackage>;

/** Her saved card as the app shows it: the last 4 only, how it was captured, who confirmed it and when. */
export const CoverCard = z.object({
  scheme: CoverScheme,
  last4: z.string().nullable(),
  nameOnCard: z.string().nullable(),
  method: CaptureMethod,
  mode: ReadMode,
  demo: z.boolean(),
  confirmMethod: AnswerMethod,
  confirmedAt: z.string(),
  /** Who saved it: her own account (`self`), a family member (with the relation), and whether it was the reader. */
  by: z.object({
    role: z.enum(["self", "family"]).nullable(),
    relation: z.string().nullable(),
    you: z.boolean(),
  }),
});
export type CoverCard = z.infer<typeof CoverCard>;

/** `PUT /api/me/patients/:pid/cover/card`: saved only after her yes (R2.4). */
export const CardInput = z.object({
  scheme: CoverScheme,
  last4: Last4.nullable().default(null),
  nameOnCard: z.string().trim().min(1).max(120).nullable().default(null),
  method: CaptureMethod,
  mode: ReadMode,
  confirm: z.object({ method: AnswerMethod }),
});
export type CardInput = z.infer<typeof CardInput>;

/** `POST /api/me/patients/:pid/cover/parse`: what she said or typed about her card. */
export const ParseInput = z.object({ text: z.string().trim().min(1).max(300), lang: LangCode });

export const ParseResult = z.object({
  scheme: CoverScheme.nullable(),
  last4: z.string().nullable(),
  mode: z.enum(["rules", "live", "none"]),
});
export type ParseResult = z.infer<typeof ParseResult>;

/** `POST /api/me/patients/:pid/cover/card/read`: a photo of her card, shrunk by the app (body ≤ 64 KB). */
export const CardImage = z.object({
  mime: z.enum(["image/jpeg", "image/png", "image/webp"]),
  base64: z
    .string()
    .min(100)
    .max(66_000)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/),
});

export const ReadCardResult = z.object({
  scheme: CoverScheme.nullable(),
  nameOnCard: z.string().nullable(),
  last4: z.string().nullable(),
  mode: z.literal("live"),
});
export type ReadCardResult = z.infer<typeof ReadCardResult>;

/** LLM contract, `read_card`: the card number as printed, which the server cuts to its last 4 at once. */
export const LlmCard = z.object({
  scheme: z.enum(["pmjay", "vay_vandana", "abark", "unclear"]),
  nameOnCard: z.string().max(120).nullable(),
  cardNumber: z.string().max(40).nullable(),
});

/** LLM contract, `parse_cover`: which card her words say she has. */
export const LlmCoverWords = z.object({
  scheme: z.enum(["pmjay", "vay_vandana", "abark", "none", "unclear"]),
  last4: z.string().max(12).nullable(),
});

// ---- The answer (CoverResult): what the patient app and the doctor panel show.

/** Where a line of the answer comes from: a fact, demo data, her record, a gap, advice, or a step. */
const LineKind = z.enum(["fact", "demo", "record", "unknown", "advice", "step"]);

/** A visit or record item a line quotes, with its source label (C19). */
export const RecordRef = z.object({
  kind: z.enum(["visit", "item"]),
  id: z.string(),
  label: SourceLabel,
  /** The words quoted, as written (a doctor's line stays in English). */
  quote: z.string().nullable(),
});
export type RecordRef = z.infer<typeof RecordRef>;

/** One line: a fixed phrase in her language with its numbers as variables (C5), and its sources. */
export const CoverLine = z.object({
  key: z.string(),
  text: z.string(),
  kind: LineKind,
  /** Ids of the facts it rests on (`FACTS`). */
  facts: z.array(z.string()),
  record: RecordRef.nullable(),
});
export type CoverLine = z.infer<typeof CoverLine>;

export const AnswerId = z.enum(["cashless", "procedure", "cost", "preauth", "eligibility"]);
export type AnswerId = z.infer<typeof AnswerId>;

/** One of the four answers (or eligibility). `closing`: "Indicative only; the scheme decides" and the desk. */
export const CoverAnswer = z.object({
  id: AnswerId,
  title: z.string(),
  lines: z.array(CoverLine),
  closing: z.array(z.string()),
});
export type CoverAnswer = z.infer<typeof CoverAnswer>;

const ChecklistId = z.enum(["card", "aadhaar", "referral", "doctor_note", "xray"]);
type ChecklistId = z.infer<typeof ChecklistId>;

/** "Usually asked for": ticked only when her record has it (R4.4). */
export const ChecklistItem = z.object({
  id: ChecklistId,
  label: z.string(),
  status: z.enum(["have", "missing", "not_needed"]),
  statusText: z.string(),
  /** What it was found in, when found: a visit or item, or her saved card. */
  detail: z.string().nullable(),
  record: RecordRef.nullable(),
});
export type ChecklistItem = z.infer<typeof ChecklistItem>;

/** One line of the draft request: what it says and where it comes from. */
export const DraftLine = z.object({ label: z.string(), text: z.string(), source: z.string().nullable() });
export type DraftLine = z.infer<typeof DraftLine>;

/** The draft request for the desk, in English (the desk reads it), every line sourced. */
export const DraftRequest = z.object({
  title: z.string(),
  to: z.string(),
  lines: z.array(DraftLine),
  request: z.string(),
  footer: z.string(),
  /** The whole draft as plain text, to copy or print. */
  plain: z.string(),
});
export type DraftRequest = z.infer<typeof DraftRequest>;

/** A fact as shown: its tag, source, link and date in the reader's language. */
export const FactOut = z.object({
  id: z.string(),
  text: z.string(),
  tag: z.enum(["P", "N"]),
  source: z.string(),
  sourceUrl: z.string(),
  asOf: z.string(),
  dateText: z.string(),
});
export type FactOut = z.infer<typeof FactOut>;

/** The procedure a confirmed visit names (`plannedProcedures`), with where it was found. */
export const PlannedRef = z.object({
  procedureId: z.string(),
  name: z.string(),
  side: z.enum(["right", "left", "both"]).nullable(),
  visitId: z.string(),
  date: z.string(),
  doctor: z.string().nullable(),
  hospitalId: z.string(),
  hospitalName: z.string().nullable(),
  sourceText: z.string(),
  label: SourceLabel,
  /** Found only in a referral: the referral sends her elsewhere, so its hospital is not the default. */
  fromReferral: z.boolean(),
});
export type PlannedRef = z.infer<typeof PlannedRef>;

/** `GET /api/me/patients/:pid/cover` and `coverPanel(d, input)`. */
export const CoverResult = z.object({
  status: z.enum(["ok", "unknown_procedure", "no_procedure"]),
  lang: LangCode,
  audience: z.enum(["doctor", "patient"]),
  procedure: z
    .object({
      id: z.string(),
      name: z.string(),
      short: z.string(),
      side: z.enum(["right", "left", "both"]).nullable(),
    })
    .nullable(),
  /** What she asked about, when it isn't a procedure Dictora knows. */
  asked: z.string().nullable(),
  hospital: z
    .object({
      id: z.string(),
      name: z.string(),
      ownership: z.enum(["private", "public"]),
      demo: z.boolean(),
      desk: z.string().nullable(),
    })
    .nullable(),
  card: CoverCard.nullable(),
  planned: PlannedRef.nullable(),
  answers: z.array(CoverAnswer),
  eligibility: CoverAnswer.nullable(),
  checklist: z.array(ChecklistItem),
  draft: DraftRequest.nullable(),
  /** NPPA knee-implant caps, as context for a knee replacement. */
  caps: z.array(z.object({ component: z.string(), cap: z.string() })).nullable(),
  /** "Indicative only; the scheme decides." and the desk: the end of every answer. */
  closing: z.array(z.string()),
  /** The spoken script: fixed phrases in her language, numbers as variables (C5). */
  say: z.array(z.string()),
  /** Every fact the answer cites. */
  facts: z.array(FactOut),
});
export type CoverResult = z.infer<typeof CoverResult>;

/** A hospital she can pick (all are fictional and labelled demo). */
export const HospitalOption = z.object({
  id: z.string(),
  name: z.string(),
  ownership: z.enum(["private", "public"]),
  city: z.string().nullable(),
  demo: z.boolean(),
});
export type HospitalOption = z.infer<typeof HospitalOption>;

/** `GET /api/me/patients/:pid/cover/start`: what the page needs before the answer. */
export const CoverStart = z.object({
  hospitals: z.array(HospitalOption),
  procedures: z.array(z.object({ id: z.string(), name: z.string(), short: z.string() })),
  planned: PlannedRef.nullable(),
  defaultHospitalId: z.string().nullable(),
  card: CoverCard.nullable(),
  ageYears: z.number().nullable(),
  /** An LLM key is set: a photo of the card can be read. */
  readCard: z.boolean(),
  /** Demo mode: the fictional demo card she may use (C9). */
  demoCard: z.object({ scheme: CoverScheme, last4: z.string(), nameOnCard: z.string() }).nullable(),
});
export type CoverStart = z.infer<typeof CoverStart>;
