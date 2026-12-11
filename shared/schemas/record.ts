import { z } from "zod";
import { LangCode } from "./api.ts";
import { ConsultationNote, DiagnosisItem, Mentioned, Plan } from "./note.ts";
import { RecordItemKind, Role, SourceLabel, TimelineEntry, TranscriptLine } from "./platform.ts";
import { ExtractMode, RecordExtract } from "./record-extract.ts";

/**
 * Shapes of P4 · share and the next-doctor brief (CH-10). Her app shares her record with a QR or a 6-digit
 * code; the doctor who claims it waits for her yes, then reads the brief, the timeline and the sources, asks
 * the record, and adds to it. The API returns exactly these.
 */

/** `open → claimed → approved | declined`; she may revoke an open, claimed or approved share; any may expire. */
export const ShareStatus = z.enum(["open", "claimed", "approved", "declined", "revoked", "expired"]);
export type ShareStatus = z.infer<typeof ShareStatus>;

/** Who claimed the share: a signed-in Dictora doctor, or a guest who typed a name and hospital (B4). */
export const ShareClaimer = z.object({
  kind: z.enum(["doctor", "guest"]),
  name: z.string(),
  hospital: z.string().nullable(),
  specialty: z.string().nullable(),
  /** True for a signed-in Dictora doctor; a guest's name and hospital are as typed, not checked. */
  signedIn: z.boolean(),
});
export type ShareClaimer = z.infer<typeof ShareClaimer>;

/** Her answer to "Allow for 24 hours?", as said or tapped, and who held the phone (C4). */
export const ShareConsent = z.object({
  given: z.boolean(),
  method: z.enum(["voice", "tap"]),
  transcript: z.string().nullable(),
  language: LangCode,
  /** The account that held the phone, and whether it is hers or family's. */
  by: z.string(),
  role: Role,
  at: z.string(),
});
export type ShareConsent = z.infer<typeof ShareConsent>;

/** One share as her app sees it: never the token, the code or the doctor's access id. */
export const Share = z.object({
  id: z.string(),
  patientId: z.string(),
  status: ShareStatus,
  createdAt: z.string(),
  /** The QR and code can be claimed until then. */
  claimUntil: z.string(),
  claimer: ShareClaimer.nullable(),
  claimedAt: z.string().nullable(),
  /** A claimed share waits for her answer until then. */
  answerBy: z.string().nullable(),
  decidedAt: z.string().nullable(),
  /** Approved: the doctor's access ends then (24 hours after her yes). */
  expiresAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
  consent: ShareConsent.nullable(),
  /** How many times the doctor opened something of hers. */
  views: z.number().int(),
});
export type Share = z.infer<typeof Share>;

/** `POST /api/me/patients/:pid/shares`: the share, and the QR token and code, shown once. */
export const ShareCreated = z.object({ share: Share, token: z.string(), code: z.string() });
export type ShareCreated = z.infer<typeof ShareCreated>;

/** `POST /api/me/patients/:pid/shares/:sid/decide`: her yes or no, by voice or tap (C4). */
export const ShareDecision = z.object({
  allow: z.boolean(),
  method: z.enum(["voice", "tap"]),
  transcript: z.string().max(500).nullable(),
  language: LangCode,
});
export type ShareDecision = z.infer<typeof ShareDecision>;

/** What a doctor-side call read, for her "Who opened it" log. */
export const ShareViewWhat = z.enum([
  "status",
  "brief",
  "timeline",
  "visit",
  "item",
  "file",
  "ask",
  "note",
  "consult",
  "similar",
  "cover",
]);
export type ShareViewWhat = z.infer<typeof ShareViewWhat>;

/** One line of the log. `date`: the visit's or item's own date, when one was opened. */
export const ShareView = z.object({ at: z.string(), what: ShareViewWhat, date: z.string().nullable() });
export type ShareView = z.infer<typeof ShareView>;

/** The QR token: 16 random bytes, base64url. */
export const SHARE_TOKEN_RE = /^[A-Za-z0-9_-]{22}$/;
/** The doctor's access id: 24 random bytes, base64url. */
export const ACCESS_ID_RE = /^[A-Za-z0-9_-]{32}$/;

/** A guest (not signed in to Dictora) says who they are; shown to her as typed (B4). */
export const GuestClaimer = z.object({
  name: z.string().trim().min(2).max(80),
  hospital: z.string().trim().min(2).max(120),
});
export type GuestClaimer = z.infer<typeof GuestClaimer>;

/**
 * `POST /api/record-access/claim`: the QR token (from `/record/?t=`) or the code she reads out. A code that
 * isn't 6 digits is a wrong try, not a bad request. `guest` is required when no doctor is signed in.
 */
export const ShareClaim = z
  .object({
    token: z.string().regex(SHARE_TOKEN_RE).optional(),
    code: z.string().min(1).max(16).optional(),
    guest: GuestClaimer.optional(),
  })
  .refine((x) => (x.token === undefined) !== (x.code === undefined), {
    message: "Send the QR token or the code.",
  });
export type ShareClaim = z.infer<typeof ShareClaim>;

export const ClaimResult = z.object({ accessId: z.string(), status: ShareStatus });
export type ClaimResult = z.infer<typeof ClaimResult>;

/** Her basics, shown to the doctor once she has said yes. */
export const SharedPatient = z.object({
  id: z.string(),
  name: z.string(),
  ageYears: z.number().nullable(),
  sex: z.enum(["M", "F", "O"]).nullable(),
  language: LangCode,
});
export type SharedPatient = z.infer<typeof SharedPatient>;

/** `GET /api/record-access/:accessId/status`: where the share stands, for the doctor's page. */
export const AccessStatus = z.object({
  status: ShareStatus,
  /** Claimed: she can answer until then. Approved: access ends then. */
  expiresAt: z.string().nullable(),
  claimer: ShareClaimer,
  /** Only once she has said yes. */
  patient: SharedPatient.nullable(),
  /** The claiming doctor may start a consult at their hospital (approved only). */
  canConsult: z.boolean(),
  /** A guest may add a note (approved only). */
  canNote: z.boolean(),
});
export type AccessStatus = z.infer<typeof AccessStatus>;

/** `GET /api/record-access/:accessId/timeline`: what she didn't hide, and how many entries she did (R2.1, R2.2). */
export const SharedTimeline = z.object({ entries: z.array(TimelineEntry), hiddenCount: z.number().int() });
export type SharedTimeline = z.infer<typeof SharedTimeline>;

/** `GET …/visits/:vid`: one visit as its doctor confirmed it, with the transcript (English and as said). */
export const SharedVisit = z.object({
  id: z.string(),
  date: z.string(),
  hospital: z.string().nullable(),
  department: z.string().nullable(),
  doctor: z.string().nullable(),
  specialty: z.string().nullable(),
  label: SourceLabel,
  transcriptLabel: SourceLabel,
  demo: z.boolean(),
  chiefComplaint: z.string().nullable(),
  findings: ConsultationNote.shape.findings,
  diagnosis: z.array(DiagnosisItem),
  plan: Plan,
  mentioned: Mentioned,
  transcript: z.array(TranscriptLine),
});
export type SharedVisit = z.infer<typeof SharedVisit>;

/** `GET …/items/:iid`: one record item, its extracted lines, and whether it has a file to open. */
export const SharedItem = z.object({
  id: z.string(),
  kind: RecordItemKind,
  title: z.string(),
  date: z.string().nullable(),
  source: z.string(),
  author: z.string().nullable(),
  label: SourceLabel,
  text: z.string().nullable(),
  extract: RecordExtract.nullable(),
  extractMode: ExtractMode.nullable(),
  /** `inline`: an image or PDF the browser shows; anything else downloads. */
  file: z
    .object({ mime: z.string().nullable(), pages: z.number().nullable(), inline: z.boolean() })
    .nullable(),
  demo: z.boolean(),
});
export type SharedItem = z.infer<typeof SharedItem>;
