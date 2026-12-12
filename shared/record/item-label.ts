import type { LangCode } from "../schemas/api.ts";
import type { RecordItemKind, SourceKey, SourceLabel } from "../schemas/platform.ts";
import type { RecordExtract } from "../schemas/record-extract.ts";
import { sourceLabel, type LabelReader } from "./provenance.ts";

/**
 * The one source label of a record item (C19): her timeline, the doctor she shares with, the assistant's
 * answers, the brief, cover and similar patients all label an item here, so it reads the same everywhere.
 */

/** Which label a record item carries, by its kind. */
export const ITEM_SOURCE: Record<RecordItemKind, SourceKey> = {
  upload: "ai_read_upload",
  recording: "patient_recording",
  abha: "abha_demo",
  guest_note: "guest_note",
};

/** What an item's label is made of: a record item, or a stored row read into these fields. */
type LabelledItem = {
  kind: RecordItemKind;
  author: string | null;
  /** Where it is from: the lab, the hospital, or what she typed. */
  source: string;
  /** The document's own date. */
  date: string | null;
  /** How its lines were read (`record_item.extract_mode`). */
  extractMode: string | null;
  extract: RecordExtract | null;
};

/** A recording carries an AI summary only when the LLM read it into lines (CH-11, C9). */
const summarised = (it: Pick<LabelledItem, "extractMode" | "extract">): boolean =>
  it.extractMode === "live" && (it.extract?.lines.length ?? 0) > 0;

/**
 * A record item's label in `lang`. A recording claims an AI summary only when the LLM read it into lines;
 * otherwise it says "Words from your recording" (CH-11, C9). A doctor she shares with reads "her" for "your".
 */
export function itemLabel(
  it: LabelledItem,
  lang: LangCode = "en-IN",
  reader: LabelReader = "patient",
): SourceLabel {
  return sourceLabel(
    ITEM_SOURCE[it.kind],
    {
      doctor: it.author,
      hospital: it.source,
      date: it.date,
      reader,
      ...(it.kind === "recording" ? { summarised: summarised(it) } : {}),
    },
    lang,
  );
}
