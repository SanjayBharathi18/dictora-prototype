import { z } from "zod";
import { LangCode } from "./api.ts";
import { ConsultationNote, DiagnosisItem, Mentioned, Plan } from "./note.ts";
import { RecordItemKind, Role, SourceKey, SourceLabel, TimelineEntry, TranscriptLine } from "./platform.ts";
import { ExtractMode, RecordExtract } from "./record-extract.ts";
import { SinceLastVisit } from "./ask.ts";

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
const GuestClaimer = z.object({
  name: z.string().trim().min(2).max(80),
  hospital: z.string().trim().min(2).max(120),
});
type GuestClaimer = z.infer<typeof GuestClaimer>;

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
const SharedPatient = z.object({
  id: z.string(),
  name: z.string(),
  ageYears: z.number().nullable(),
  sex: z.enum(["M", "F", "O"]).nullable(),
  language: LangCode,
});
type SharedPatient = z.infer<typeof SharedPatient>;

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
  /**
   * Her visit today with the claiming doctor at their hospital, not yet confirmed (waiting or in the consult):
   * "Start a consult" opens it again instead of a new token. Null otherwise.
   */
  openVisit: z.object({ visitId: z.string(), tokenNo: z.number().int() }).nullable().default(null),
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

/** Where a brief line comes from (R3.2, C19): its label, the visit or item, and the words it rests on. */
export const BriefSource = z.object({
  sourceKey: SourceKey,
  label: z.string(),
  visitId: z.string().nullable(),
  itemId: z.string().nullable(),
  /** The words in the source, as written or said. */
  quote: z.string(),
  date: z.string().nullable(),
  doctor: z.string().nullable(),
  /** The chunk that holds the quote (`shared/record/chunks.ts`), to point at in the source view. */
  chunkId: z.string().nullable(),
});
export type BriefSource = z.infer<typeof BriefSource>;

/**
 * How a line was found: from the note's own fields (`note`), by the rules regex over the doctor's words
 * (`rules`, shown as "Rules mode"), or by the LLM with its quote grounded in the doctor's words (`live`).
 */
export const LineMode = z.enum(["note", "rules", "live"]);
export type LineMode = z.infer<typeof LineMode>;

export const BriefLine = BriefSource.extend({
  id: z.string(),
  text: z.string(),
  /** A second line in the UI: "as of 12 Oct 2026 · Dr Ananya Rao". */
  detail: z.string().nullable(),
  mode: LineMode,
  /** The same fact in other sources, newest first (the same diagnosis at three visits). */
  also: z.array(BriefSource),
});
export type BriefLine = z.infer<typeof BriefLine>;

const LoopKind = z.enum(["test", "referral", "follow_up", "stopped", "watch"]);
type LoopKind = z.infer<typeof LoopKind>;

/** What an earlier visit left open (R4.1): never the AI's own ideas (C1). */
export const OpenLoop = BriefLine.extend({
  kind: LoopKind,
  /** Follow-ups: when it was due (YYYY-MM-DD), when a time was given. */
  due: z.string().nullable(),
  /** Stopped medicines: the drug, and the reason as the doctor gave it. */
  drug: z.string().nullable(),
  reason: z.string().nullable(),
});
export type OpenLoop = z.infer<typeof OpenLoop>;

/** "Since last visit" (P4.3): counted from her latest visit at the viewer's hospital, else her latest one. */
export const BriefSince = SinceLastVisit.extend({
  from: BriefSource.nullable(),
  atViewerHospital: z.boolean(),
});
export type BriefSince = z.infer<typeof BriefSince>;

/**
 * A procedure the newest visit names, for the P3 and P5 panels: as a plan (`plannedProcedures`), or as done
 * ("Status post right total knee replacement", `doneProcedures`), never both.
 */
export const BriefProcedure = z.object({
  id: z.string(),
  name: z.string(),
  side: z.enum(["right", "left", "both"]).nullable(),
  /** Where the newest visit names it: the plan, or the words that say it was done. */
  source: BriefSource,
  status: z.enum(["planned", "done"]).default("planned"),
  /** A done procedure's plan: the newest earlier visit that planned it, when there is one. */
  planned: BriefSource.nullable().default(null),
});
export type BriefProcedure = z.infer<typeof BriefProcedure>;

/** `GET /api/record-access/:accessId/brief`: one screen, every line traceable to its source (R3). */
export const Brief = z.object({
  patient: SharedPatient,
  /** YYYY-MM-DD in IST: medicines are current as of this day. */
  today: z.string(),
  problems: z.array(BriefLine),
  medicines: z.array(BriefLine),
  allergies: z.array(BriefLine),
  results: z.array(BriefLine),
  loops: z.array(OpenLoop),
  since: BriefSince.nullable(),
  procedure: BriefProcedure.nullable(),
  hiddenCount: z.number().int(),
  counts: z.object({ visits: z.number().int(), items: z.number().int() }),
  /** Stopped medicines and watch-fors: by rules only, by the LLM for every visit, or for some. */
  extraction: z.enum(["rules", "live", "partial"]),
  /** Built from fictional demo data (C9). */
  demo: z.boolean(),
});
export type Brief = z.infer<typeof Brief>;

/** `POST /api/record-access/:accessId/ask`: the doctor's question, typed, dictated or spoken (R5). */
export const AskQuestion = z.object({
  question: z.string().trim().min(2).max(500),
  /** The language it was asked in. The answer is English either way (platform.md §6.4). */
  lang: LangCode.optional(),
});
export type AskQuestion = z.infer<typeof AskQuestion>;

/** `POST /api/record-access/:accessId/notes`: a guest doctor's note, typed or dictated (R6.2). */
export const GuestNote = z.object({ text: z.string().trim().min(2).max(4000) });
export type GuestNote = z.infer<typeof GuestNote>;

/** The saved note: a `guest_note` record item in her record, with its label (C19). */
export const GuestNoteSaved = z.object({ id: z.string(), label: SourceLabel });
export type GuestNoteSaved = z.infer<typeof GuestNoteSaved>;

/** `POST /api/record-access/:accessId/consult`: a visit for her at the doctor's hospital, opened in the consult screen (R6.1). */
export const ConsultStarted = z.object({ visitId: z.string(), tokenNo: z.number().int(), url: z.string() });
export type ConsultStarted = z.infer<typeof ConsultStarted>;

/** `GET /api/record-access/:accessId/similar` and `/cover`: which procedure (a `PROCEDURES` id or its name). */
export const PanelQuery = z.object({
  procedure: z.string().trim().max(80).optional(),
  lang: LangCode.optional(),
});
export type PanelQuery = z.infer<typeof PanelQuery>;
