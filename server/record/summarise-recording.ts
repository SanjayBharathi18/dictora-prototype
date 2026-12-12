import type { LlmCall } from "../ai/llm.ts";
import { platformPrompt } from "../ai/platform-prompts.ts";
import { promptText } from "../ai/prompt-input.ts";
import { fromLlm, groundRecordingLines } from "../../shared/record/sources.ts";
import { RecordExtract, type ExtractLine } from "../../shared/schemas/record-extract.ts";
import { LlmExtract } from "../../shared/schemas/sources.ts";
import type { LangCode } from "../../shared/schemas/api.ts";

/**
 * Summarising her recording of a visit (CH-11.R4.4, C1, C15): short lines of what was said, each with the
 * transcript words it comes from (`sourceText`). A line stays only if those words were said (`isGrounded`)
 * and every number in it was said too (`groundRecordingLines`); the rest are dropped and counted.
 */

/** The most of a transcript sent to the model: its end, where the plan and the follow-up are said. */
export const MAX_SUMMARY_CHARS = 60_000;

export type SummaryOutcome =
  | { ok: true; extract: RecordExtract; dropped: number }
  /** `nothing_said`: nothing about her health; `nothing_grounded`: every line was dropped. */
  | { ok: false; reason: "nothing_said" | "nothing_grounded" | "llm_failed" };

export async function summariseRecording(
  llm: LlmCall,
  transcript: string,
  o: { language: LangCode; title: string; date: string | null; place: string | null; today: string },
  signal: AbortSignal,
): Promise<SummaryOutcome> {
  const words = transcript.trim();
  if (!words) return { ok: false, reason: "nothing_said" };
  const sent = words.length > MAX_SUMMARY_CHARS ? words.slice(-MAX_SUMMARY_CHARS) : words;
  let raw: LlmExtract;
  try {
    raw = await llm({
      system: platformPrompt("summarise-recording"),
      user: `<transcript language="${o.language}">\n${promptText(sent)}\n</transcript>`,
      schema: LlmExtract,
      label: "summarise_recording",
      signal,
    });
  } catch {
    return { ok: false, reason: "llm_failed" };
  }
  if (!raw.readable || raw.lines.length === 0) return { ok: false, reason: "nothing_said" };
  const read = fromLlm(raw, { pages: 1, today: o.today, keepSourceText: true });
  // Checked against every word she kept, not only the part sent.
  const { kept, dropped } = groundRecordingLines(read.lines, words);
  if (kept.length === 0) return { ok: false, reason: "nothing_grounded" };
  const lines: ExtractLine[] = kept.map((l, i) => ({ ...l, id: `l${i + 1}`, page: 1 }));
  const extract = RecordExtract.safeParse({
    docType: "visit_recording",
    title: o.title.slice(0, 120),
    date: o.date,
    facility: o.place?.slice(0, 120) ?? null,
    author: null,
    lines,
  });
  if (!extract.success) return { ok: false, reason: "llm_failed" };
  return { ok: true, extract: extract.data, dropped: dropped.length };
}
