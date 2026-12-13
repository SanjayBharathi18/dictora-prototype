import { asciiDigits } from "../parse/numbers.ts";
import { clip } from "../parse/words.ts";
import type { ExtractLine, RecordExtract } from "../schemas/record-extract.ts";
import type { LlmExtract, UploadDocType, UploadMime } from "../schemas/sources.ts";

/**
 * Pure rules of the record sources: what type a file is by its bytes, how many pages a PDF has, the ABHA
 * number and how an extract is kept. No I/O.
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
 * not read (or that reading failed), so the timeline never makes it look read.
 */
export function uploadTitle(docType: UploadDocType, mime: string, state: "not_read" | "failed"): string {
  const what = mime === "application/pdf" ? "PDF" : "photo";
  return `${DOC_TITLE[docType]} (${what}) · ${state === "failed" ? "reading failed" : "not read"}`;
}

/** A real calendar date, not after `today` (both YYYY-MM-DD). */
export function isPastDate(date: string, today: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === date && date <= today && date >= "1900-01-01";
}

const clean = (s: string | null | undefined, max: number): string | null => {
  const v = s?.replace(/\s+/g, " ").trim();
  return v ? v.slice(0, max) : null;
};

/**
 * An extract as the server keeps it: blank lines gone, ids "l1", "l2", … in order, every page within the
 * file, a real date that isn't in the future (else null), and no `sourceText` (a paper quotes no words).
 * Values stay exactly as read.
 */
export function cleanExtract(x: RecordExtract, o: { pages: number | null; today: string }): RecordExtract {
  const maxPage = Math.max(1, Math.min(50, o.pages ?? 50));
  const lines = x.lines.flatMap((l) => {
    const text = clean(l.text, 500);
    if (!text) return [];
    return [
      {
        ...l,
        text,
        page: Math.min(Math.max(1, Math.trunc(l.page) || 1), maxPage),
        sourceText: null,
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

/** A field within its limit, or null: a value too long to be a value is dropped, never cut. */
const within = (s: string | null, max: number): string | null => {
  const v = s?.replace(/\s+/g, " ").trim();
  return v && v.length <= max ? v : null;
};

/**
 * The LLM's answer as an extract: ids "l1", "l2", …, the schema's limits applied (a too-long name, value
 * or unit is dropped, the line's text keeps it; a too-long line is cut with "…"), then `cleanExtract`.
 */
export function fromLlm(raw: LlmExtract, o: { pages: number | null; today: string }): RecordExtract {
  const lines: ExtractLine[] = raw.lines.map((l, i) => {
    const text = l.text.replace(/\s+/g, " ").trim();
    const name = within(l.medicine?.name ?? null, 80);
    return {
      id: `l${i + 1}`,
      page: l.page,
      kind: l.kind,
      text: clip(text, 500),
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
