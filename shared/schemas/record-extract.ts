import { z } from "zod";

/**
 * What was read out of a record item. The record sources write it into `record_item.extract_json`
 * (uploads read by AI, demo files, ABHA demo records). The share reads it to build chunks, the brief and open
 * loops, and the assistant and similar patients read it through those.
 *
 * Every line keeps the page it came from, so each fact can be shown with its source.
 * `visit_recording` and `sourceText` are left from her own recording of a visit (removed in Dec 2026), so an
 * older summary still parses; nothing fills them now.
 */

export const DocType = z.enum([
  "prescription",
  "lab_report",
  "imaging_report",
  "discharge_summary",
  "referral_letter",
  "visit_recording",
  "other",
]);
export type DocType = z.infer<typeof DocType>;

export const ExtractLineKind = z.enum([
  "lab_value", // a test with a value: "HbA1c 7.9 %"
  "impression", // a report's conclusion: "Severe tricompartmental OA, right knee, KL grade IV"
  "finding", // a reported finding that is not the conclusion
  "diagnosis",
  "medicine",
  "procedure", // done or planned: "Phacoemulsification with IOL, right eye"
  "advice",
  "follow_up",
  "other",
]);
export type ExtractLineKind = z.infer<typeof ExtractLineKind>;

const ExtractMedicine = z.object({
  name: z.string().min(1).max(80),
  strength: z.string().max(40).nullable(),
  dose: z.string().max(40).nullable(),
  frequency: z.string().max(40).nullable(),
  duration: z.string().max(40).nullable(),
});
type ExtractMedicine = z.infer<typeof ExtractMedicine>;

export const ExtractLine = z.object({
  /** Unique within the item: "l1", "l2", … Chunk ids are built from it. */
  id: z.string().min(1).max(20),
  /** 1-based page of the file (1 for a photo, a recording or a typed note). */
  page: z.number().int().min(1).max(50),
  kind: ExtractLineKind,
  /** The line as printed, or for a recording the summary line. */
  text: z.string().min(1).max(500),
  /** For a test, result or study: its name as printed ("HbA1c", "X-ray both knees AP and lateral"). */
  test: z.string().max(80).nullable(),
  value: z.string().max(40).nullable(),
  unit: z.string().max(30).nullable(),
  refRange: z.string().max(60).nullable(),
  flag: z.enum(["high", "low", "abnormal", "normal"]).nullable(),
  side: z.enum(["right", "left", "both"]).nullable(),
  medicine: ExtractMedicine.nullable(),
  /** An older recording's summary only: the words this line came from. Null on everything read now. */
  sourceText: z.string().max(500).nullable(),
});
export type ExtractLine = z.infer<typeof ExtractLine>;

export const RecordExtract = z.object({
  docType: DocType,
  /** A short title for the timeline: "X-ray report, both knees". */
  title: z.string().min(1).max(120),
  /** The date printed on the document (YYYY-MM-DD), if any. */
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  facility: z.string().max(120).nullable(),
  /** The doctor, lab or radiologist named on it. */
  author: z.string().max(120).nullable(),
  lines: z.array(ExtractLine).max(200),
});
export type RecordExtract = z.infer<typeof RecordExtract>;

/**
 * How `record_item.extract_json` was made (`record_item.extract_mode`): `live` = read by the LLM, `demo` =
 * shipped pre-read with a demo file, `none` = stored but not read (zero keys), `failed` = the read failed.
 */
export const ExtractMode = z.enum(["live", "demo", "none", "failed"]);
export type ExtractMode = z.infer<typeof ExtractMode>;

/** A blank line with every optional field null, for building extracts in code and tests. */
export function extractLine(
  part: Pick<ExtractLine, "id" | "kind" | "text"> & Partial<ExtractLine>,
): ExtractLine {
  return {
    page: 1,
    test: null,
    value: null,
    unit: null,
    refRange: null,
    flag: null,
    side: null,
    medicine: null,
    sourceText: null,
    ...part,
  };
}

/** Reads `record_item.extract_json` safely: anything that doesn't match the schema is treated as absent. */
export function parseExtract(json: string | null | undefined): RecordExtract | null {
  if (!json) return null;
  try {
    const parsed = RecordExtract.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
