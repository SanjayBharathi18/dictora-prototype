import type { LangCode } from "../../../shared/schemas/api.ts";
import type { EducationSource, ThreadMessage, ThreadSource } from "../../../shared/schemas/patient.ts";
import type { Dose } from "../../../shared/schemas/platform.ts";
import type { Vars } from "../../../shared/i18n/t.ts";
import { parseYesNo } from "../../../shared/parse/commands.ts";
import { sourceLabel } from "../../../shared/record/provenance.ts";

/**
 * What the Ask view shows and says for each message, without the page: kept apart so it can be
 * tested in Node. The view's own words are `p2.*` keys, built here by `tpOf` (the patient app's strings test
 * reads the core dictionary only; `talk.test.ts` checks these).
 */

export type Tp = (key: string, vars?: Vars) => string;

/** `tp("talk.hint")` reads the key `p2.talk.hint`. */
export function tpOf(t: (key: string, vars?: Vars) => string): Tp {
  return (key, vars) => t(`p2.${key}`, vars);
}

/** The rows she reads: her questions, the answers and her doctors' replies (forwards and alerts are theirs). */
export function shown(messages: readonly ThreadMessage[]): ThreadMessage[] {
  return messages.filter((m) => m.kind === "question" || m.kind === "answer" || m.kind === "reply");
}

/** How a message looks: each kind of reply has its own colour and icon. */
export type Tone =
  "question" | "record" | "emergency" | "forwarded" | "offer" | "general" | "reply" | "plain";

export function toneOf(m: ThreadMessage): Tone {
  if (m.kind === "question") return "question";
  if (m.kind === "reply") return "reply";
  switch (m.answerKind) {
    case "record":
      return "record";
    case "emergency":
      return "emergency";
    case "forwarded":
      return "forwarded";
    case "offer":
      return "offer";
    case "education":
      return "general";
    default:
      return "plain";
  }
}

/** The text a message shows, its language, and whether English is shown to someone who reads another. */
export function bodyOf(
  m: ThreadMessage,
  viewer: LangCode,
): { text: string; lang: LangCode; englishNote: boolean } {
  if (m.kind === "reply") {
    if (m.translated) return { text: m.translated, lang: m.lang, englishNote: false };
    return { text: m.text, lang: "en-IN", englishNote: viewer !== "en-IN" };
  }
  return {
    text: m.text,
    lang: m.lang,
    englishNote: m.kind === "answer" && m.lang === "en-IN" && viewer !== "en-IN",
  };
}

/**
 * What is said aloud: the reply in her language. For general information, only the lines in her language
 * (the warning and the title), not the English text or the credit line.
 */
export function spokenOf(m: ThreadMessage, viewer: LangCode, inEnglishNote: string): string {
  const body = bodyOf(m, viewer);
  if (m.answerKind !== "education") return body.text;
  const lines = body.text.split("\n");
  const cut = lines.indexOf(inEnglishNote);
  return (cut > 0 ? lines.slice(0, cut) : lines.slice(0, -1)).join("\n");
}

/** Is the offer on this answer still open: "Search trusted health sites?" or "Shall I send it?" not yet answered. */
export function openOffer(
  messages: readonly ThreadMessage[],
  answer: ThreadMessage,
): "education" | "forward" | null {
  const q = messages.find((m) => m.id === answer.parentId);
  if (!q || q.status !== "offered") return null;
  return answer.answerKind === "offer" ? "education" : answer.answerKind === "none" ? "forward" : null;
}

/** The newest answer whose offer still waits for her yes or no: a spoken "yes" answers it (beat 8 of the knee journey). */
export function latestOffer(
  messages: readonly ThreadMessage[],
): { answer: ThreadMessage; kind: "education" | "forward" } | null {
  const last = shown(messages).at(-1);
  if (!last || last.kind !== "answer") return null;
  const kind = openOffer(messages, last);
  return kind ? { answer: last, kind } : null;
}

/** A short yes or no ("ஆமா", "haan", "no thanks"); anything longer is a new question, not an answer. */
export function quickYesNo(text: string): "yes" | "no" | null {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 3) return null;
  const yn = parseYesNo(text);
  return yn === "yes" || yn === "no" ? yn : null;
}

export type SourceLine = { label: string; quote: string; notChecked: boolean };

/** Each record line an answer rests on, with its one source label in her language. */
export function sourceLines(sources: readonly ThreadSource[], lang: LangCode): SourceLine[] {
  return sources.flatMap((s) =>
    s.type === "record"
      ? [
          {
            label: sourceLabel(s.sourceKey, { doctor: s.doctor, hospital: s.hospital, date: s.date }, lang)
              .text,
            quote: s.quote,
            notChecked: s.sourceKey === "ai_read_upload" || s.sourceKey === "patient_recording",
          },
        ]
      : [],
  );
}

export function educationSource(sources: readonly ThreadSource[]): EducationSource | null {
  return sources.find((s): s is EducationSource => s.type === "education") ?? null;
}

/** Her doctors' replies she has not seen yet, oldest first. */
export function unseenReplies(messages: readonly ThreadMessage[]): ThreadMessage[] {
  return messages.filter((m) => m.kind === "reply" && !m.seen);
}

/** The emergency reply's first sentence, as the banner's headline, and the rest under it. */
export function splitHeadline(text: string): { head: string; rest: string } {
  const [first = "", ...more] = text.split("\n");
  const m = /^(.+?[.!?।])\s+(.+)$/su.exec(first);
  const head = m ? m[1]! : first;
  return { head, rest: [m ? m[2]! : "", ...more].filter(Boolean).join("\n") };
}

/** The medicine she takes next today, as the doctor wrote it: the first suggestion asks when to take it. */
export function nextMedicine(doses: readonly Dose[]): string | null {
  const open = doses.find((d) => d.status === "due" || d.status === "missed" || d.status === "upcoming");
  return (open ?? doses[0])?.medicine.trim() || null;
}

/**
 * The suggestion chips: three questions of the three kinds that answer at once from her record or go to her
 * doctor (none of them an emergency, so a tap never raises an alert).
 */
export function suggestions(tp: Tp, medicine: string | null): string[] {
  return [
    medicine ? tp("talk.suggest.when", { medicine }) : null,
    tp("talk.suggest.visit"),
    tp("talk.suggest.pain"),
  ].filter((s): s is string => Boolean(s));
}

/** The question a doctor's reply answers: the reply's parent is the forward, whose parent is her question. */
export function repliedTo(messages: readonly ThreadMessage[], reply: ThreadMessage): ThreadMessage | null {
  const byId = (id: string | null) => (id ? messages.find((m) => m.id === id) : undefined);
  const parent = byId(reply.parentId);
  if (!parent) return null;
  if (parent.kind === "question") return parent;
  const question = byId(parent.parentId);
  return question?.kind === "question" ? question : null;
}
