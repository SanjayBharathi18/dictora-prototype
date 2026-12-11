import { isGrounded, tokens } from "../clinical/verify.ts";
import { asciiDigits } from "../parse/numbers.ts";
import type { ExtractLine, RecordExtract } from "../schemas/record-extract.ts";
import type { LlmExtract, SpokenLine, UploadDocType, UploadMime } from "../schemas/sources.ts";

/**
 * Pure rules of the record sources (CH-11): what a file really is, how many pages a PDF has, the ABHA
 * number, how an extract is kept, a recording's words and which summary lines may stay (C1). No I/O.
 */

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

/** The file's type from its first bytes, or null. The type the phone declared must match it. */
export function sniffMime(bytes: Uint8Array): UploadMime | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => bytes[i] === x)) return "image/png";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return "image/webp";
  // A PDF may have a few bytes before its header (the format allows up to 1,024).
  if (ascii(bytes, 0, 1024).includes("%PDF-")) return "application/pdf";
  return null;
}

/**
 * How many pages a PDF has: its page tree's `/Count` (the largest one is the root's), else its page
 * objects. Null when neither can be seen (both inside compressed object streams): the limit can't be
 * checked then, and the file is accepted.
 */
export function pdfPageCount(bytes: Uint8Array): number | null {
  const text = new TextDecoder("latin1").decode(bytes);
  let tree = 0;
  for (const m of text.matchAll(/\/Type\s*\/Pages\b/g)) {
    const near = text.slice(Math.max(0, m.index - 400), m.index + 400);
    for (const c of near.matchAll(/\/Count\s+(\d{1,5})\b/g)) tree = Math.max(tree, Number(c[1]));
  }
  if (tree > 0) return tree;
  const objects = text.match(/\/Type\s*\/Page(?![A-Za-z])/g)?.length ?? 0;
  return objects > 0 ? objects : null;
}

/** An ABHA number: 14 digits, written with or without spaces or dashes ("91-1234-5678-9012"). */
export function normalizeAbha(raw: string): string | null {
  const digits = asciiDigits(raw).replace(/[\s-]/g, "");
  return /^\d{14}$/.test(digits) ? digits : null;
}

/** Only this is ever kept or shown: "xx-xxxx-xxxx-9012". */
export function maskAbha(digits: string): string {
  return `xx-xxxx-xxxx-${digits.slice(-4)}`;
}

const MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
  "image/svg+xml": "svg",
};

/** The file extension for a stored file: `uploads/<itemId>.<ext>`. */
export function extForMime(mime: string): string {
  return MIME_EXT[mime] ?? "bin";
}

const DOC_TITLE: Record<UploadDocType, string> = {
  prescription: "Prescription",
  lab_report: "Lab report",
  imaging_report: "Scan report",
  discharge_summary: "Discharge summary",
  other: "Document",
};

/**
 * The title of an upload that the AI has not read: what she said it is, photo or PDF, and that it was
 * not read (or that reading failed), so the timeline never makes it look read (C9, C19).
 */
export function uploadTitle(docType: UploadDocType, mime: string, state: "not_read" | "failed"): string {
  const what = mime === "application/pdf" ? "PDF" : "photo";
  return `${DOC_TITLE[docType]} (${what}) · ${state === "failed" ? "reading failed" : "not read"}`;
}

/** Where a recording is: open, summarised, kept as words only (no key), or its summary failed. */
export type RecordingState = "open" | "summarised" | "not_summarised" | "summary_failed";

const RECORDING_STATE: Record<RecordingState, string> = {
  open: "in progress",
  summarised: "",
  not_summarised: "not summarised",
  summary_failed: "summary failed",
};

/**
 * "Visit recording · Dr Rao, Lakeside Clinic", then its state ("in progress", "not summarised", "summary
 * failed"): CH-09's label for a recording always says "AI summary", so the title carries the truth (C9).
 */
export function recordingTitle(doctor: string | null, place: string | null, state: RecordingState): string {
  const who = [doctor, place]
    .map((x) => x?.trim())
    .filter(Boolean)
    .join(", ");
  return ["Visit recording", who, RECORDING_STATE[state]].filter(Boolean).join(" · ");
}

/** A real calendar date, not after `today` (both YYYY-MM-DD). */
export function isPastDate(date: string, today: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === date && date <= today && date >= "1900-01-01";
}

/** `date` moved by `days` (YYYY-MM-DD; negative goes back). */
export function shiftDate(date: string, days: number): string {
  const t = Date.parse(`${date}T00:00:00Z`) + days * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

const clean = (s: string | null | undefined, max: number): string | null => {
  const v = s?.replace(/\s+/g, " ").trim();
  return v ? v.slice(0, max) : null;
};

/**
 * An extract as the server keeps it: blank lines gone, ids "l1", "l2", … in order, every page within the
 * file, a real date that isn't in the future (else null), and `sourceText` only where words are quoted
 * (recordings). Values stay exactly as read.
 */
export function cleanExtract(
  x: RecordExtract,
  o: { pages: number | null; today: string; keepSourceText: boolean },
): RecordExtract {
  const maxPage = Math.max(1, Math.min(50, o.pages ?? 50));
  const lines = x.lines.flatMap((l) => {
    const text = clean(l.text, 500);
    if (!text) return [];
    return [
      {
        ...l,
        text,
        page: Math.min(Math.max(1, Math.trunc(l.page) || 1), maxPage),
        sourceText: o.keepSourceText ? clean(l.sourceText, 500) : null,
      },
    ];
  });
  return {
    ...x,
    title: clean(x.title, 120) ?? "Document",
    date: x.date && isPastDate(x.date, o.today) ? x.date : null,
    facility: clean(x.facility, 120),
    author: clean(x.author, 120),
    lines: lines.slice(0, 200).map((l, i) => ({ ...l, id: `l${i + 1}` })),
  };
}

/** A field within its limit, or null: a value too long to be a value is dropped, never cut (C1). */
const within = (s: string | null, max: number): string | null => {
  const v = s?.replace(/\s+/g, " ").trim();
  return v && v.length <= max ? v : null;
};

/**
 * The LLM's answer as an extract: ids "l1", "l2", …, the schema's limits applied (a too-long name, value
 * or unit is dropped, the line's text keeps it; a too-long line is cut with "…"), then `cleanExtract`.
 */
export function fromLlm(
  raw: LlmExtract,
  o: { pages: number | null; today: string; keepSourceText: boolean },
): RecordExtract {
  const lines: ExtractLine[] = raw.lines.map((l, i) => {
    const text = l.text.replace(/\s+/g, " ").trim();
    const name = within(l.medicine?.name ?? null, 80);
    return {
      id: `l${i + 1}`,
      page: l.page,
      kind: l.kind,
      text: text.length > 500 ? `${text.slice(0, 499)}…` : text,
      test: within(l.test, 80),
      value: within(l.value, 40),
      unit: within(l.unit, 30),
      refRange: within(l.refRange, 60),
      flag: l.flag,
      side: l.side,
      medicine:
        l.medicine && name
          ? {
              name,
              strength: within(l.medicine.strength, 40),
              dose: within(l.medicine.dose, 40),
              frequency: within(l.medicine.frequency, 40),
              duration: within(l.medicine.duration, 40),
            }
          : null,
      sourceText: l.sourceText,
    };
  });
  return cleanExtract(
    {
      docType: raw.docType,
      title: raw.title,
      date: raw.date && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : null,
      facility: raw.facility,
      author: raw.author,
      lines,
    },
    o,
  );
}

/** A report's conclusions: they lead the item's text, so the timeline shows them first. */
const CONCLUSIONS = new Set<ExtractLine["kind"]>(["impression", "diagnosis", "procedure"]);

/**
 * The item's text, for the timeline and the record's chunks: the conclusions (impressions, diagnoses,
 * procedures) first, then every other line in page order, one per line, each as read.
 */
export function itemText(x: RecordExtract): string {
  const byPage = [...x.lines].sort((a, b) => a.page - b.page);
  return [...byPage.filter((l) => CONCLUSIONS.has(l.kind)), ...byPage.filter((l) => !CONCLUSIONS.has(l.kind))]
    .map((l) => l.text)
    .join("\n");
}

const ENGLISH_LINE = /^\[English:\s*(.*)\]$/;

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * A recording's words as `record_item.text`: one line per utterance, its English (from cloud speech) on
 * the next line as "[English: …]", the scribe's transcript format (`parseTranscriptLines`).
 */
export function transcriptText(lines: readonly SpokenLine[]): string {
  return lines
    .flatMap((l) => {
      const text = oneLine(l.text);
      const english = l.english ? oneLine(l.english) : "";
      if (!text) return [];
      return english && english !== text ? [text, `[English: ${english}]`] : [text];
    })
    .join("\n");
}

/** The utterances of a stored transcript, each with its English when there is one. */
export function transcriptLines(text: string | null | undefined): { text: string; english: string | null }[] {
  const out: { text: string; english: string | null }[] = [];
  for (const raw of (text ?? "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const en = ENGLISH_LINE.exec(line);
    const prev = out.at(-1);
    if (en && prev && prev.english === null) prev.english = en[1]!.trim() || null;
    else out.push({ text: line, english: null });
  }
  return out;
}

const NUMBER = /^\d+(?:\.\d+)?$/;

/** The numbers in a text, as `tokens()` reads them (digits of any script, number words). */
function numbersIn(text: string): string[] {
  return tokens(text).filter((t) => NUMBER.test(t));
}

/**
 * Which summary lines of her recording may stay (C1, C15): a line stays only if it quotes the words it
 * comes from (`sourceText`), those words were said (`isGrounded` against the transcript), and every number
 * in the line (text, value, strength, dose) was said too. Everything else is dropped.
 */
export function groundRecordingLines(
  lines: readonly ExtractLine[],
  transcript: string,
): { kept: ExtractLine[]; dropped: ExtractLine[] } {
  const said = new Set(tokens(transcript));
  const kept: ExtractLine[] = [];
  const dropped: ExtractLine[] = [];
  for (const l of lines) {
    const quote = l.sourceText?.trim() ?? "";
    const numbers = [l.text, l.value, l.medicine?.strength, l.medicine?.dose]
      .filter((x): x is string => Boolean(x))
      .flatMap(numbersIn);
    const ok = quote !== "" && isGrounded(quote, transcript) && numbers.every((n) => said.has(n));
    (ok ? kept : dropped).push(l);
  }
  return { kept, dropped };
}
