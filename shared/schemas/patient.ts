import { z } from "zod";
import { LangCode } from "./api.ts";
import { SourceKey } from "./platform.ts";

/**
 * Shapes of P2, talk to my prescription (CH-12): her thread with the assistant, the doctor inbox, and the LLM
 * contracts the pipeline checks. One schema per shape; the API returns exactly these.
 */

/** What a question is (platform.md §4.2). `emergency` is set by rules only, never by the LLM (C17). */
export const Intent = z.enum(["emergency", "record", "treatment", "education", "other"]);
export type Intent = z.infer<typeof Intent>;

/** The emergency phrase groups (`shared/patient/emergency.ts`). */
export const EmergencyKind = z.enum([
  "chest_pain",
  "breathless",
  "fainting",
  "bleeding",
  "clot_signs",
  "fall",
  "confusion",
  "stroke",
  "allergy",
  "self_harm",
]);
export type EmergencyKind = z.infer<typeof EmergencyKind>;

export const Feeling = z.enum(["better", "same", "worse"]);
export type Feeling = z.infer<typeof Feeling>;

/** Which body part the daily feeling question names, from her record. */
export const FeelingAsk = z.enum(["knee", "hip", "general"]);
export type FeelingAsk = z.infer<typeof FeelingAsk>;

export const TapOrVoice = z.enum(["voice", "tap"]);
export type TapOrVoice = z.infer<typeof TapOrVoice>;

/** A line of her record quoted in an answer or a forward, with what its source label needs (C19). */
export const RecordSource = z.object({
  type: z.literal("record"),
  sourceKey: SourceKey,
  doctor: z.string().nullable(),
  hospital: z.string().nullable(),
  /** YYYY-MM-DD */
  date: z.string().nullable(),
  /** The words as the record has them. */
  quote: z.string(),
  visitId: z.string().nullable(),
  itemId: z.string().nullable(),
});
export type RecordSource = z.infer<typeof RecordSource>;

/** A trusted public source for general information (P2.3): the MedlinePlus credit stays with the text. */
export const EducationSource = z.object({
  type: z.literal("education"),
  topicId: z.string().nullable(),
  title: z.string(),
  url: z.string(),
  source: z.string(),
  retrieved: z.string(),
  /** The saved copy shipped with the app, not a live fetch. */
  saved: z.boolean(),
});
export type EducationSource = z.infer<typeof EducationSource>;

/** A fixed, reviewed phrase (`p2.say.*`): the emergency reply, the forward note, the offers. */
export const PhraseSource = z.object({ type: z.literal("phrase"), key: z.string() });
export type PhraseSource = z.infer<typeof PhraseSource>;

/** Her doctor's own reply. */
export const DoctorSource = z.object({ type: z.literal("doctor"), doctorId: z.string(), doctor: z.string() });
export type DoctorSource = z.infer<typeof DoctorSource>;

export const ThreadSource = z.discriminatedUnion("type", [
  RecordSource,
  EducationSource,
  PhraseSource,
  DoctorSource,
]);
export type ThreadSource = z.infer<typeof ThreadSource>;

export const MessageKind = z.enum(["question", "answer", "forward", "reply", "alert", "feeling"]);
export type MessageKind = z.infer<typeof MessageKind>;

/**
 * What an `answer` row is: from her record; the emergency reply; "sent to your doctor"; the offer to search;
 * general information; "no search"; "I can't answer that"; "not in your record".
 */
export const AnswerKind = z.enum([
  "record",
  "emergency",
  "forwarded",
  "offer",
  "education",
  "declined",
  "other",
  "none",
]);
export type AnswerKind = z.infer<typeof AnswerKind>;

/**
 * One message of her thread. `mode`: answers `live` | `rules` | `saved` | `fixed`; replies (the translation)
 * `live` | `same` | `none` | `unfaithful`. `english` null on a question = not translated (zero keys).
 */
export const ThreadMessage = z.object({
  id: z.string(),
  kind: MessageKind,
  parentId: z.string().nullable(),
  at: z.string(),
  lang: LangCode,
  text: z.string(),
  english: z.string().nullable(),
  translated: z.string().nullable(),
  backTranslation: z.string().nullable(),
  intent: Intent.nullable(),
  mode: z.string().nullable(),
  status: z.string().nullable(),
  sources: z.array(ThreadSource),
  answerKind: AnswerKind.nullable(),
  emergency: EmergencyKind.nullable(),
  /** Forwards, alerts and replies: the doctor. */
  doctor: z.object({ id: z.string(), name: z.string() }).nullable(),
  /** Questions and feelings: who asked (her, or family for her). */
  by: z.object({ accountId: z.string(), self: z.boolean(), relation: z.string().nullable() }).nullable(),
  /** Replies: she has seen it. */
  seen: z.boolean(),
  demo: z.boolean(),
});
export type ThreadMessage = z.infer<typeof ThreadMessage>;

/** `GET /api/me/patients/:pid/thread`. */
export const ThreadResponse = z.object({
  messages: z.array(ThreadMessage),
  feeling: z.object({ today: Feeling.nullable(), ask: FeelingAsk }),
  unseenReplies: z.number().int(),
});
export type ThreadResponse = z.infer<typeof ThreadResponse>;

/** `POST /api/me/patients/:pid/ask`. `heardEnglish`: cloud speech's English of what she said, if any. */
export const AskInput = z.object({
  text: z.string().trim().min(1).max(1000),
  method: z.enum(["voice", "typed"]),
  heardEnglish: z.string().max(1000).nullish(),
});
export type AskInput = z.infer<typeof AskInput>;

export const AskNext = z.enum(["offer_education", "offer_forward"]);
export type AskNext = z.infer<typeof AskNext>;

export const AskReply = z.object({
  question: ThreadMessage,
  replies: z.array(ThreadMessage),
  next: AskNext.nullable(),
});
export type AskReply = z.infer<typeof AskReply>;

/** `POST /api/me/patients/:pid/thread/:qid/education`: her yes or no to "Search trusted health sites?". */
export const EducationInput = z.object({ yes: z.boolean(), method: TapOrVoice });
export type EducationInput = z.infer<typeof EducationInput>;

export const RepliesResponse = z.object({ replies: z.array(ThreadMessage) });
export type RepliesResponse = z.infer<typeof RepliesResponse>;

/** `POST /api/me/patients/:pid/feelings`. */
export const FeelingInput = z.object({ feeling: Feeling, method: TapOrVoice });
export type FeelingInput = z.infer<typeof FeelingInput>;

// ---------------------------------------------------------------- the doctor inbox

export const ReplyMode = z.enum(["live", "same", "none", "unfaithful"]);
export type ReplyMode = z.infer<typeof ReplyMode>;

export const InboxReply = z.object({
  id: z.string(),
  at: z.string(),
  text: z.string(),
  translated: z.string().nullable(),
  backTranslation: z.string().nullable(),
  mode: ReplyMode,
  lang: LangCode,
});
export type InboxReply = z.infer<typeof InboxReply>;

/** One row of `GET /api/doctor/inbox`: a question forwarded to this doctor, or an emergency alert. */
export const InboxItem = z.object({
  id: z.string(),
  kind: z.enum(["forward", "alert"]),
  at: z.string(),
  /** forward: open | replied · alert: new | seen */
  status: z.string(),
  patient: z.object({
    id: z.string(),
    name: z.string(),
    ageYears: z.number().nullable(),
    sex: z.enum(["M", "F", "O"]).nullable(),
    language: LangCode,
  }),
  /** Family who asked for her ("son"), or null when she asked. */
  askedBy: z.string().nullable(),
  /** Her words, as said or typed. */
  text: z.string(),
  lang: LangCode,
  /** The English; null = not translated (zero keys). */
  english: z.string().nullable(),
  quotes: z.array(RecordSource),
  emergency: EmergencyKind.nullable(),
  replies: z.array(InboxReply),
  demo: z.boolean(),
});
export type InboxItem = z.infer<typeof InboxItem>;

export const InboxResponse = z.object({ items: z.array(InboxItem) });
export type InboxResponse = z.infer<typeof InboxResponse>;

/** `POST /api/doctor/inbox/:id/preview`. */
export const ReplyPreviewInput = z.object({ text: z.string().trim().min(1).max(2000) });

export const ReplyPreview = z.object({
  lang: LangCode,
  translated: z.string().nullable(),
  backTranslation: z.string().nullable(),
  mode: ReplyMode,
  /** Sent back with the reply, so the stored translation is the one the doctor saw (C5). */
  token: z.string(),
});
export type ReplyPreview = z.infer<typeof ReplyPreview>;

/** `POST /api/doctor/inbox/:id/reply`: the doctor's English, and the previewed translation if any. */
export const ReplyInput = z.object({
  text: z.string().trim().min(1).max(2000),
  source: z.enum(["voice", "wispr", "typed"]),
  translated: z.string().max(4000).nullable(),
  backTranslation: z.string().max(4000).nullable(),
  token: z.string().max(200).nullable(),
});
export type ReplyInput = z.infer<typeof ReplyInput>;

// ---------------------------------------------------------------- LLM contracts (checked on the server)

/** `intent.md`: the intent, the English of her question, and a general English topic term (never personal). */
export const LlmIntent = z.object({
  intent: z.enum(["record", "treatment", "education", "other"]),
  english: z.string().max(1000),
  topic: z.string().max(80).nullable(),
});
export type LlmIntent = z.infer<typeof LlmIntent>;

/** `answer.md`: a verified text said in another language. */
export const LlmTranslation = z.object({ text: z.string().max(4000) });
export type LlmTranslation = z.infer<typeof LlmTranslation>;

/** `education.md`: summary sentences, each with the words of the fetched text it rests on. */
export const LlmSummary = z.object({
  sentences: z.array(z.object({ text: z.string().max(400), quote: z.string().max(600) })).max(6),
});
export type LlmSummary = z.infer<typeof LlmSummary>;
