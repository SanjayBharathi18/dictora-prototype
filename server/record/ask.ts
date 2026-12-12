import { z } from "zod";
import type { LangCode } from "../../shared/schemas/api.ts";
import type { AskAudience, AskResult, Passage } from "../../shared/schemas/ask.ts";
import type { Deps } from "../http.ts";
import { log } from "../log.ts";
import { LlmUnusable } from "../ai/llm.ts";
import { platformPrompt } from "../ai/platform-prompts.ts";
import { chunksFor, type Chunk } from "../../shared/record/chunks.ts";
import { retrieve } from "../../shared/record/retrieve.ts";
import { verifyAnswer } from "../../shared/record/verify-answer.ts";
import { recordDrugNames } from "../../shared/record/open-loops.ts";
import { loadRecord } from "./record.ts";

export type AskInput = {
  patientId: string;
  question: string;
  audience: AskAudience;
  lang: LangCode;
  signal?: AbortSignal;
};

/** The whole ask, model call included: the first model's 4 s and one fallback's 3 s, then Rules mode. */
export const ASK_MS = 8000;

/** How many passages are retrieved, given to the model, and shown. */
const ASK_PASSAGES = 6;

/** The rules-mode lead-in: the passages are the answer (C7, C9). */
export const RULES_LEAD_IN =
  "Rules mode: no AI answer. These passages from the record match the question, best first.";

/** What the model returns (prompts/runtime/platform/ask.md): sentences, each citing passages by their S-id. */
const LlmAnswer = z.object({
  unanswerable: z.boolean(),
  sentences: z
    .array(
      z.object({
        text: z.string().max(400),
        citations: z.array(z.object({ id: z.string().max(12), quote: z.string().max(300) })).max(4),
      }),
    )
    .max(6),
});

const passage = (c: Chunk): Passage => ({
  chunkId: c.id,
  sourceKey: c.sourceKey,
  label: c.label,
  date: c.date,
  doctor: c.doctor,
  visitId: c.visitId ?? null,
  itemId: c.itemId ?? null,
  text: c.text,
});

/**
 * Ask the record (CH-10.R5, contracts.md; CH-12 calls it for the patient): retrieve the best chunks of the
 * record the audience may see; with an LLM key, the model answers from those chunks only, citing them; the
 * verifier drops what isn't in them; if nothing survives (or no key, or the model fails), the passages are
 * the answer ("Rules mode"). The answer is always English. Audience `doctor` leaves out hidden visits and
 * items; `patient` includes them. Never logs the question or the answer.
 */
export async function askRecord(d: Deps, input: AskInput): Promise<AskResult> {
  const nothing: AskResult = { answer: "", citations: [], mode: "rules", unanswerable: true, passages: [] };
  const record = loadRecord(d, input.patientId, input.audience);
  if (!record) return nothing;
  const top = retrieve(input.question, chunksFor(record, "en-IN", input.audience), ASK_PASSAGES).map(
    (r) => r.chunk,
  );
  if (!top.length) return nothing;
  const passages = top.map(passage);
  const rules: AskResult = {
    answer: RULES_LEAD_IN,
    citations: [],
    mode: "rules",
    unanswerable: false,
    passages,
  };
  if (!d.llm || d.cfg.llmMode !== "live") return rules;

  // The model sees short ids (S1…S6); its citations are mapped back to chunk ids before the check.
  const ids = new Map(top.map((c, i) => [`S${i + 1}`, c.id]));
  try {
    const out = await d.llm({
      system: platformPrompt("ask"),
      user: JSON.stringify({
        question: input.question,
        audience: input.audience,
        passages: top.map((c, i) => ({ id: `S${i + 1}`, source: c.label, date: c.date, text: c.text })),
      }),
      schema: LlmAnswer,
      label: "ask_record",
      signal: input.signal,
    });
    if (out.unanswerable && !out.sentences.length)
      return { answer: "", citations: [], mode: "live", unanswerable: true, passages };
    const verified = verifyAnswer(
      {
        unanswerable: out.unanswerable,
        sentences: out.sentences.map((s) => ({
          text: s.text,
          citations: s.citations.map((c) => ({
            chunkId: ids.get(c.id.trim().toUpperCase()) ?? c.id,
            quote: c.quote,
          })),
        })),
      },
      top,
      { knownDrugs: recordDrugNames(record) },
    );
    log("info", "ask_verified", {
      audience: input.audience,
      kept: verified.sentences.length,
      dropped: verified.dropped.map((x) => x.why),
    });
    if (!verified.sentences.length) return rules;
    return {
      answer: verified.answer,
      citations: verified.citations,
      mode: "live",
      unanswerable: false,
      passages,
    };
  } catch (e) {
    log("warn", "ask_failed", {
      audience: input.audience,
      reason: e instanceof LlmUnusable ? "unusable" : input.signal?.aborted ? "timeout" : "error",
    });
    return rules;
  }
}
