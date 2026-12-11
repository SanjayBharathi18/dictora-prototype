import { z } from "zod";
import { LangCode } from "./api.ts";
import { RecordItemKind, SourceLabel } from "./platform.ts";
import { DocType, ExtractLine, ExtractLineKind, ExtractMode } from "./record-extract.ts";

/**
 * Shapes of the record sources (CH-11): uploads read by AI, demo files, ABHA (demo) and her own
 * recordings of a visit. Every request body is checked with these; the API returns exactly these.
 */

/** The files she can upload: the ones the LLM reads inline (`server/ai/llm.ts`). */
export const UploadMime = z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
export type UploadMime = z.infer<typeof UploadMime>;

/** What she says the paper is. It names the item until the AI reads it. */
export const UploadDocType = z.enum([
  "prescription",
  "lab_report",
  "imaging_report",
  "discharge_summary",
  "other",
]);
export type UploadDocType = z.infer<typeof UploadDocType>;

/** The largest file: 6 MB (a PDF; a photo is downscaled on the phone to well under 1 MB). */
export const MAX_UPLOAD_BYTES = 6_000_000;
/** The most pages a PDF may have. */
export const MAX_PDF_PAGES = 5;
/** 6 MB as base64: 8,000,000 characters. */
export const MAX_UPLOAD_BASE64 = Math.ceil(MAX_UPLOAD_BYTES / 3) * 4;

const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** `POST /api/me/patients/:pid/uploads`: the file as base64 (no `data:` prefix). */
export const UploadInput = z.object({
  docType: UploadDocType,
  mime: UploadMime,
  data: z
    .string()
    .min(16)
    .max(MAX_UPLOAD_BASE64)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/),
  /** The date printed on the paper, when she knows it. */
  date: IsoDate.nullable().default(null),
});
export type UploadInput = z.infer<typeof UploadInput>;

/** The demo documents (`shared/record/demo-files.ts`). */
export const DemoDocKey = z.enum([
  "xray-knees",
  "old-prescription",
  "cbc-report",
  "abha-cataract",
  "abha-renal",
]);
export type DemoDocKey = z.infer<typeof DemoDocKey>;

/** `POST /api/me/patients/:pid/demo-files`: one of the picker's documents. */
export const DemoFileInput = z.object({ key: DemoDocKey });

/** `POST /api/me/patients/:pid/abha`: 14 digits, with or without spaces or dashes. */
export const AbhaLinkInput = z.object({ abhaNumber: z.string().trim().min(1).max(32) });

/** `GET /api/me/patients/:pid/abha`. Only the last 4 digits are ever kept. */
export const AbhaStatus = z.object({
  /** Linking works only in demo mode: there is no real ABDM connection. */
  available: z.boolean(),
  linked: z.boolean(),
  /** "xx-xxxx-xxxx-4821" */
  abhaMasked: z.string().nullable(),
  linkedAt: z.string().nullable(),
  demo: z.boolean(),
});
export type AbhaStatus = z.infer<typeof AbhaStatus>;

/** How a recording's words were heard: cloud speech, the browser's recognition, or typed. */
export const SttKind = z.enum(["cloud", "browser", "typed"]);
export type SttKind = z.infer<typeof SttKind>;

/** Before the microphone opens (C4): the doctor's yes (her tap) and her own yes, by voice or tap. */
export const RecordingConsent = z.object({
  doctorAgreed: z.boolean(),
  given: z.boolean(),
  method: z.enum(["voice", "tap"]),
  /** What the microphone heard for her yes; null for a tap. */
  transcript: z.string().max(500).nullable(),
  language: LangCode,
});
export type RecordingConsent = z.infer<typeof RecordingConsent>;

/** `POST /api/me/patients/:pid/recordings`: consent, then the recording item is opened. */
export const RecordingStart = z.object({
  consent: RecordingConsent,
  /** The language the microphone listens in. */
  language: LangCode,
  stt: SttKind,
  doctor: z.string().trim().max(80).nullable().default(null),
  place: z.string().trim().max(120).nullable().default(null),
});
export type RecordingStart = z.infer<typeof RecordingStart>;

/** One utterance as heard, with its English when cloud speech gave one. */
export const SpokenLine = z.object({
  text: z.string().trim().min(1).max(2000),
  english: z.string().trim().max(2000).nullable().default(null),
});
export type SpokenLine = z.infer<typeof SpokenLine>;

/** `POST …/recordings/:iid/lines`: a batch, numbered so a retried batch is stored once. */
export const RecordingLines = z.object({
  seq: z.number().int().min(1).max(1_000_000),
  stt: SttKind,
  lines: z.array(SpokenLine).min(1).max(50),
});
export type RecordingLines = z.infer<typeof RecordingLines>;

/** `POST …/recordings/:iid/finish`. */
export const RecordingFinish = z.object({
  /** Null when it is not known: a recording left open (a closed tab) and stopped later from its page. */
  durationSec: z
    .number()
    .int()
    .min(0)
    .max(6 * 3600)
    .nullable(),
});

export const RecordingInfo = z.object({
  status: z.enum(["recording", "done"]),
  /** Every way its words were heard, e.g. ["cloud", "browser"] after a switch to the browser mic. */
  stt: z.array(SttKind),
  language: LangCode,
  durationSec: z.number().nullable(),
  lineCount: z.number(),
  startedAt: z.string(),
});
export type RecordingInfo = z.infer<typeof RecordingInfo>;

/** The file of an item, served through `requireAccess`. */
export const ItemFile = z.object({ mime: z.string(), pages: z.number().nullable(), url: z.string() });

/** One record item as the patient app shows it (`GET /api/me/patients/:pid/items/:iid`). */
export const ItemView = z.object({
  id: z.string(),
  kind: RecordItemKind,
  title: z.string(),
  /** YYYY-MM-DD, or null when nobody knows the paper's date. */
  date: z.string().nullable(),
  /** The one source label (C19), from the item's kind. */
  label: SourceLabel,
  facility: z.string().nullable(),
  author: z.string().nullable(),
  hidden: z.boolean(),
  demo: z.boolean(),
  /** `live` read by AI, `demo` pre-read, `none` not read, `failed`; null for a typed or guest note. */
  extractMode: ExtractMode.nullable(),
  docType: DocType.nullable(),
  /** What was read, each line with its page; for a recording, the grounded summary lines. */
  lines: z.array(ExtractLine),
  text: z.string().nullable(),
  /** A recording's words, as heard. */
  transcript: z.array(z.object({ text: z.string(), english: z.string().nullable() })),
  file: ItemFile.nullable(),
  /** The server has an LLM key and this item can be read (again) or summarised. */
  canRead: z.boolean(),
  recording: RecordingInfo.nullable(),
  createdAt: z.string(),
});
export type ItemView = z.infer<typeof ItemView>;

/** `GET /api/me/patients/:pid/items`: her items without their lines and words. */
export const ItemSummary = ItemView.omit({ lines: true, text: true, transcript: true }).extend({
  lineCount: z.number(),
});
export type ItemSummary = z.infer<typeof ItemSummary>;

export const ItemList = z.object({ items: z.array(ItemSummary), canRead: z.boolean() });
export type ItemList = z.infer<typeof ItemList>;

/** Why a read or a summary gave nothing (the item is then `failed`). */
export const ReadReason = z.enum(["nothing_read", "llm_failed", "nothing_said", "nothing_grounded", "busy"]);
export type ReadReason = z.infer<typeof ReadReason>;

/** `POST …/items/:iid/read`, and an upload, demo file or recording reply: the item as it is now. */
export const ItemReply = z.object({ item: ItemView, reason: ReadReason.nullable().default(null) });
export type ItemReply = z.infer<typeof ItemReply>;

/** `POST …/recordings/:iid/finish`: the item, or `discarded` when no words were kept. */
export const RecordingFinished = z.object({
  item: ItemView.nullable(),
  discarded: z.boolean(),
  reason: ReadReason.nullable(),
});
export type RecordingFinished = z.infer<typeof RecordingFinished>;

/** `POST …/recordings/:iid/lines`. */
export const LinesReply = z.object({ ok: z.literal(true), lineCount: z.number(), duplicate: z.boolean() });
export type LinesReply = z.infer<typeof LinesReply>;

/** `POST …/abha`. */
export const AbhaLinked = z.object({ status: AbhaStatus, imported: z.number(), items: z.array(ItemSummary) });
export type AbhaLinked = z.infer<typeof AbhaLinked>;

/**
 * What the LLM returns when it reads a file (`read_upload`) or summarises her recording
 * (`summarise_recording`): a RecordExtract without ids and without length limits, which are applied
 * after (`fromLlm` in `shared/record/sources.ts`), so one long printed line doesn't fail the whole read.
 */
export const LlmLine = z.object({
  page: z.number().int(),
  kind: ExtractLineKind,
  text: z.string(),
  test: z.string().nullable(),
  value: z.string().nullable(),
  unit: z.string().nullable(),
  refRange: z.string().nullable(),
  flag: z.enum(["high", "low", "abnormal", "normal"]).nullable(),
  side: z.enum(["right", "left", "both"]).nullable(),
  medicine: z
    .object({
      name: z.string(),
      strength: z.string().nullable(),
      dose: z.string().nullable(),
      frequency: z.string().nullable(),
      duration: z.string().nullable(),
    })
    .nullable(),
  sourceText: z.string().nullable(),
});
export type LlmLine = z.infer<typeof LlmLine>;

export const LlmExtract = z.object({
  /** False when nothing in the file (or the words) can be read: a photo that is not a document, a blur. */
  readable: z.boolean(),
  docType: DocType,
  title: z.string(),
  date: z.string().nullable(),
  facility: z.string().nullable(),
  author: z.string().nullable(),
  lines: z.array(LlmLine).max(200),
});
export type LlmExtract = z.infer<typeof LlmExtract>;
