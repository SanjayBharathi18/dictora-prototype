import { z } from "zod";

/**
 * The ask engine's contract (platform.md §6.4). CH-10 builds `askRecord` (server/record/ask.ts); CH-12 (P2)
 * calls it for the patient, and the doctor-side "Ask the record" calls it for doctor B. Answers are always
 * English; CH-12 translates for her under checkFaithful (C5).
 */

export const AskAudience = z.enum(["doctor", "patient"]);
export type AskAudience = z.infer<typeof AskAudience>;

/** One citable piece of her record. `sourceKey` is a key of `sourceLabel()` in shared/record/provenance.ts. */
export const Passage = z.object({
  chunkId: z.string(),
  sourceKey: z.string(),
  label: z.string(),
  date: z.string().nullable(),
  doctor: z.string().nullable(),
  visitId: z.string().nullable(),
  itemId: z.string().nullable(),
  text: z.string(),
});
export type Passage = z.infer<typeof Passage>;

export const Citation = Passage.omit({ text: true }).extend({ quote: z.string() });
export type Citation = z.infer<typeof Citation>;

export const AskResult = z.object({
  /** English. Empty when `unanswerable`. In rules mode, a short lead-in; the passages are the answer. */
  answer: z.string(),
  citations: z.array(Citation),
  mode: z.enum(["live", "rules"]),
  unanswerable: z.boolean(),
  /** The retrieved passages, best first: the rules-mode answer, and the context shown under a live answer. */
  passages: z.array(Passage),
});
export type AskResult = z.infer<typeof AskResult>;

/** "Since last visit" for doctor B's brief (P4.3): built by CH-10 from check-ins, plus CH-12's thread. */
export const SinceLastVisit = z.object({
  since: z.string(),
  doses: z.object({ taken: z.number().int(), notTaken: z.number().int(), unsure: z.number().int() }),
  feelings: z.array(z.object({ at: z.string(), text: z.string() })),
  questions: z.array(z.object({ at: z.string(), text: z.string(), status: z.string() })),
  alerts: z.array(z.object({ at: z.string(), kind: z.string(), text: z.string() })),
});
export type SinceLastVisit = z.infer<typeof SinceLastVisit>;
