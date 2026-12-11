import { isGrounded, numbersIn } from "../clinical/verify.ts";
import type { Citation } from "../schemas/ask.ts";
import type { Chunk } from "./chunks.ts";
import { drugsIn } from "./open-loops.ts";
import { labelDate } from "./provenance.ts";

/**
 * The verifier of "Ask the record" (CH-10.R5.3, platform.md §6.4): an answer sentence is kept only when
 *
 *   - it cites at least one chunk that was given to the model (an unknown id is dropped),
 *   - each kept citation's quote is grounded in its chunk (`isGrounded`; an ungrounded one is dropped),
 *   - every number in it appears in a cited chunk (its text, label or date), and
 *   - every drug name in it appears in a cited chunk (formulary names and brands, her record's own drug
 *     names, common drug endings, and a list of drugs the formulary doesn't hold, such as apixaban).
 *
 * Anything that fails is dropped, never repaired. Each kept sentence gets a bracket with its first source:
 * "Diclofenac was stopped for gastritis [Dr Ananya Rao, 13 Aug 2026]". Pure.
 */

export type DraftSentence = { text: string; citations: { chunkId: string; quote: string }[] };
export type Draft = { unanswerable: boolean; sentences: DraftSentence[] };
export type VerifiedSentence = { text: string; citations: Citation[] };
export type DropReason = "uncited" | "number" | "drug";
export type Verification = {
  sentences: VerifiedSentence[];
  dropped: { text: string; why: DropReason }[];
  /** The kept sentences, each with its bracket. Empty when nothing survived. */
  answer: string;
  /** Every kept citation, once. */
  citations: Citation[];
};

/** Drugs a model may name that the formulary doesn't hold (CH-16's discharge, the usual suspects). */
export const EXTRA_DRUGS: readonly string[] = [
  "apixaban",
  "rivaroxaban",
  "dabigatran",
  "edoxaban",
  "warfarin",
  "acenocoumarol",
  "heparin",
  "enoxaparin",
  "ticagrelor",
  "prasugrel",
  "digoxin",
  "insulin",
  "gliclazide",
  "sitagliptin",
  "vildagliptin",
  "teneligliptin",
  "empagliflozin",
  "dapagliflozin",
  "ramipril",
  "enalapril",
  "bisoprolol",
  "carvedilol",
  "torsemide",
  "spironolactone",
  "hydrochlorothiazide",
  "chlorthalidone",
  "rosuvastatin",
  "methylprednisolone",
  "tapentadol",
  "morphine",
  "naproxen",
  "etoricoxib",
  "celecoxib",
  "esomeprazole",
  "ranitidine",
  "famotidine",
];

export function toCitation(chunk: Chunk, quote: string): Citation {
  return {
    chunkId: chunk.id,
    sourceKey: chunk.sourceKey,
    label: chunk.label,
    date: chunk.date,
    doctor: chunk.doctor,
    visitId: chunk.visitId ?? null,
    itemId: chunk.itemId ?? null,
    quote,
  };
}

/** "[Dr Ananya Rao, 13 Aug 2026]": the source's doctor (else its label) and date. */
export function bracket(c: Pick<Citation, "doctor" | "label" | "date">): string {
  const who = c.doctor?.trim() || c.label.split(" · ")[0]!.trim();
  return `[${c.date ? `${who}, ${labelDate(c.date)}` : who}]`;
}

/** A sentence without any brackets the model wrote, ending in a full stop. */
function clean(text: string): string {
  const t = text
    .replace(/\[[^\]]{0,60}\]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;:!?])/g, "$1")
    .trim();
  return !t || /[.!?]$/.test(t) ? t : `${t}.`;
}

/** The numbers a set of chunks supports: in their text and labels, and the parts of their dates. */
function supportedNumbers(chunks: readonly Chunk[]): Set<number> {
  const out = new Set<number>();
  for (const c of chunks) {
    for (const n of numbersIn(c.text)) out.add(n);
    for (const n of numbersIn(c.label)) out.add(n);
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(c.date ?? "");
    if (m) for (const x of m.slice(1)) out.add(Number(x));
  }
  return out;
}

export function verifyAnswer(
  draft: Draft,
  chunks: readonly Chunk[],
  opts: { knownDrugs?: readonly string[] } = {},
): Verification {
  const byId = new Map(chunks.map((c) => [c.id, c]));
  const known = [...EXTRA_DRUGS, ...(opts.knownDrugs ?? [])];
  const sentences: VerifiedSentence[] = [];
  const dropped: Verification["dropped"] = [];
  for (const s of draft.sentences) {
    const text = clean(s.text);
    if (!text) continue;
    const cites = s.citations.flatMap((ci) => {
      const chunk = byId.get(ci.chunkId);
      const quote = ci.quote.trim();
      return chunk && quote && isGrounded(quote, chunk.text) ? [{ chunk, quote }] : [];
    });
    if (!cites.length) {
      dropped.push({ text, why: "uncited" });
      continue;
    }
    const cited = cites.map((x) => x.chunk);
    const allowed = supportedNumbers(cited);
    if (numbersIn(text).some((n) => !allowed.has(n))) {
      dropped.push({ text, why: "number" });
      continue;
    }
    const citedText = cited.map((c) => c.text).join("\n");
    const citedDrugs = new Set(drugsIn(citedText, known).map((h) => h.name.toLowerCase()));
    const lower = citedText.toLowerCase();
    if (
      drugsIn(text, known).some(
        (h) => !citedDrugs.has(h.name.toLowerCase()) && !lower.includes(h.name.toLowerCase()),
      )
    ) {
      dropped.push({ text, why: "drug" });
      continue;
    }
    sentences.push({ text, citations: cites.map((x) => toCitation(x.chunk, x.quote)) });
  }
  const citations: Citation[] = [];
  for (const s of sentences)
    for (const c of s.citations)
      if (!citations.some((x) => x.chunkId === c.chunkId && x.quote === c.quote)) citations.push(c);
  const answer = sentences
    .map((s) => `${s.text.replace(/[.!?]$/, "")} ${bracket(s.citations[0]!)}.`)
    .join(" ");
  return { sentences, dropped, answer, citations };
}
