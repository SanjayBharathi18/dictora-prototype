import type { LlmCall } from "../ai/llm.ts";
import { platformPrompt } from "../ai/platform-prompts.ts";
import { fromLlm } from "../../shared/record/sources.ts";
import { RecordExtract } from "../../shared/schemas/record-extract.ts";
import { LlmExtract, type UploadDocType, type UploadMime } from "../../shared/schemas/sources.ts";

/**
 * Reading an upload with the LLM (CH-11.R1.3, C1): the lines printed on the paper, copied as written,
 * each with its page. An image that is not a paper (an X-ray film, a scan) is never interpreted: the
 * prompt asks for `readable: false`, and the item stays unread.
 */

const DOC_WORDS: Record<UploadDocType, string> = {
  prescription: "a prescription",
  lab_report: "a lab report",
  imaging_report: "a scan or X-ray report",
  discharge_summary: "a discharge summary",
  other: "a medical paper",
};

export type ReadOutcome =
  | { ok: true; extract: RecordExtract }
  /** `nothing_read`: the model found no text to copy; `llm_failed`: no usable answer in time. */
  | { ok: false; reason: "nothing_read" | "llm_failed" };

export async function readUpload(
  llm: LlmCall,
  file: { bytes: Uint8Array; mime: UploadMime; docType: UploadDocType; pages: number | null },
  today: string,
  signal: AbortSignal,
): Promise<ReadOutcome> {
  const user = [
    `The patient says this file is ${DOC_WORDS[file.docType]}.`,
    file.mime === "application/pdf"
      ? `It is a PDF with ${file.pages ?? "an unknown number of"} page(s).`
      : "It is a photo (page 1).",
    `Today is ${today}; a date after today is not a printed date.`,
    "Copy the lines printed or written on it, as the rules say.",
  ].join("\n");
  let raw: LlmExtract;
  try {
    raw = await llm({
      system: platformPrompt("read-upload"),
      user,
      schema: LlmExtract,
      label: "read_upload",
      signal,
      images: [{ mime: file.mime, base64: Buffer.from(file.bytes).toString("base64") }],
    });
  } catch {
    return { ok: false, reason: "llm_failed" };
  }
  if (!raw.readable) return { ok: false, reason: "nothing_read" };
  const extract = RecordExtract.safeParse(
    fromLlm(raw, { pages: file.mime === "application/pdf" ? file.pages : 1, today, keepSourceText: false }),
  );
  if (!extract.success) return { ok: false, reason: "llm_failed" };
  if (extract.data.lines.length === 0) return { ok: false, reason: "nothing_read" };
  return { ok: true, extract: extract.data };
}
