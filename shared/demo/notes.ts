import { emptyNote, type ConsultationNote, type DiagnosisItem } from "../schemas/note.ts";
import type { LangCode } from "../schemas/api.ts";

/**
 * Builders for the demo's confirmed visits (Meenakshi's GP visits and the knee journey after them): each
 * item is one the doctor said, with the words it came from, and each visit keeps its conversation.
 */

/** One line of a visit's conversation; `atSec` counts from the start of the visit. */
export type DemoLine = {
  stage: "qa" | "findings" | "diagnosis" | "plan";
  speaker: "doctor" | "patient";
  lang: LangCode;
  text: string;
  /** The English of a line said in Tamil. */
  english: string | null;
  atSec: number;
};

/** What every item the doctor said carries: its id and the doctor's words. */
export const said = (id: string, sourceText: string) => ({
  id,
  sourceText,
  provenance: "doctor" as const,
  flags: [],
});

/** A diagnosis the doctor said, in his or her words. */
export const dx = (
  id: string,
  sourceText: string,
  text: string,
  kind: DiagnosisItem["kind"],
): DiagnosisItem => ({
  ...said(id, sourceText),
  text,
  kind,
});

/** A visit's lines: hers in Tamil (with the English), the doctor's in English, 45 seconds apart. */
export const lines = (...l: [DemoLine["stage"], DemoLine["speaker"], string, string?][]): DemoLine[] =>
  l.map(([stage, speaker, text, english], i) => ({
    stage,
    speaker,
    lang: speaker === "patient" ? "ta-IN" : "en-IN",
    text,
    english: english ?? null,
    atSec: 20 + i * 45,
  }));

/** A confirmed note: the conversation turns from the visit's `qa` lines, then what `fill` sets. */
export function note(id: string, l: DemoLine[], fill: (n: ConsultationNote) => void): ConsultationNote {
  const n = emptyNote();
  n.conversation = l
    .filter((x) => x.stage === "qa")
    .map((x, i) => ({
      ...said(`${id}-turn-${i + 1}`, x.text),
      speaker: x.speaker,
      english: x.english ?? x.text,
      original: x.text,
      originalLang: x.lang,
    }));
  fill(n);
  return n;
}
