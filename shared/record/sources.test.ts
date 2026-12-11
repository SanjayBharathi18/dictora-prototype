import { test } from "node:test";
import assert from "node:assert/strict";
import { extractLine, RecordExtract } from "../schemas/record-extract.ts";
import { LlmExtract, MAX_UPLOAD_BASE64, UploadInput, type LlmLine } from "../schemas/sources.ts";
import {
  cleanExtract,
  extForMime,
  fromLlm,
  groundRecordingLines,
  isPastDate,
  itemText,
  maskAbha,
  normalizeAbha,
  pdfPageCount,
  recordingTitle,
  shiftDate,
  sniffMime,
  transcriptLines,
  transcriptText,
  uploadTitle,
} from "./sources.ts";

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));

test("a file's type comes from its bytes, whatever the phone says", () => {
  assert.equal(sniffMime(bytes([0xff, 0xd8, 0xff, 0xe0], "JFIF")), "image/jpeg");
  assert.equal(sniffMime(bytes([0x89], "PNG", [0x0d, 0x0a, 0x1a, 0x0a, 0])), "image/png");
  assert.equal(sniffMime(bytes("RIFF", [1, 2, 3, 4], "WEBPVP8 ")), "image/webp");
  assert.equal(sniffMime(bytes("%PDF-1.7\n")), "application/pdf");
  assert.equal(sniffMime(bytes([0xef, 0xbb, 0xbf], "%PDF-1.4")), "application/pdf", "junk before the header");
  assert.equal(sniffMime(bytes("<svg xmlns=")), null);
  assert.equal(sniffMime(bytes("GIF89a")), null);
  assert.equal(sniffMime(new Uint8Array()), null);
});

const pdf = (body: string) => bytes(`%PDF-1.4\n${body}\n%%EOF`);

test("a PDF's pages come from its page tree, else its page objects, else unknown", () => {
  const tree = pdf(
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Kids [3 0 R 4 0 R 5 0 R] /Count 3 /Type /Pages >> endobj\n" +
      "3 0 obj << /Type /Page /Parent 2 0 R >> endobj 4 0 obj << /Type /Page >> endobj 5 0 obj << /Type/Page >> endobj",
  );
  assert.equal(pdfPageCount(tree), 3);
  // A tree with an inner node: the root's count is the total.
  assert.equal(
    pdfPageCount(pdf("<< /Type /Pages /Count 7 /Kids [9 0 R] >> << /Type /Pages /Count 2 /Parent 1 0 R >>")),
    7,
  );
  assert.equal(pdfPageCount(pdf("<< /Type /Page >> ".repeat(6))), 6, "no tree: the page objects");
  assert.equal(pdfPageCount(pdf("<< /Filter /FlateDecode /Length 900 >> stream ... endstream")), null);
});

test("ABHA: 14 digits in any spelling; only the last 4 are kept", () => {
  assert.equal(normalizeAbha("91-1234-5678-9012"), "91123456789012");
  assert.equal(normalizeAbha(" 9112 3456 7890 12 "), "91123456789012");
  assert.equal(normalizeAbha("௯௧௧௨௩௪௫௬௭௮௯௦௧௨"), "91123456789012", "Tamil digits");
  assert.equal(normalizeAbha("1234567890123"), null, "13 digits");
  assert.equal(normalizeAbha("123456789012345"), null, "15 digits");
  assert.equal(normalizeAbha("12-3456-7890-12ab"), null);
  assert.equal(maskAbha("91123456789012"), "xx-xxxx-xxxx-9012");
});

test("titles say what the paper is and that it was not read", () => {
  assert.equal(uploadTitle("lab_report", "image/jpeg", "not_read"), "Lab report (photo) · not read");
  assert.equal(
    uploadTitle("discharge_summary", "application/pdf", "failed"),
    "Discharge summary (PDF) · reading failed",
  );
  assert.equal(
    recordingTitle("Dr Rao", "Lakeside Clinic", "open"),
    "Visit recording · Dr Rao, Lakeside Clinic · in progress",
  );
  assert.equal(recordingTitle(null, " ", "summarised"), "Visit recording");
  assert.equal(recordingTitle("Dr Rao", null, "not_summarised"), "Visit recording · Dr Rao · not summarised");
  assert.equal(
    recordingTitle(null, "Lakeside", "summary_failed"),
    "Visit recording · Lakeside · summary failed",
  );
  assert.equal(extForMime("image/jpeg"), "jpg");
  assert.equal(extForMime("image/svg+xml"), "svg");
  assert.equal(extForMime("text/html"), "bin");
});

test("dates: real calendar days, never in the future", () => {
  assert.equal(isPastDate("2026-02-28", "2026-12-11"), true);
  assert.equal(isPastDate("2026-02-30", "2026-12-11"), false);
  assert.equal(isPastDate("2026-12-12", "2026-12-11"), false);
  assert.equal(isPastDate("12/03/2026", "2026-12-11"), false);
  assert.equal(shiftDate("2026-12-13", -87), "2026-09-17");
  assert.equal(shiftDate("2024-02-28", 1), "2024-02-29");
});

const read: RecordExtract = {
  docType: "lab_report",
  title: "  Renal   function test ",
  date: "2031-01-01",
  facility: " Demo Lab ",
  author: null,
  lines: [
    extractLine({ id: "x", kind: "lab_value", text: " Creatinine  0.9 mg/dL ", page: 4, sourceText: "said" }),
    extractLine({ id: "y", kind: "other", text: "   " }),
    extractLine({ id: "z", kind: "impression", text: "Normal renal function", page: 1 }),
  ],
};

test("an extract is kept tidy: ids in order, pages in the file, no future date, no quotes for uploads", () => {
  const x = cleanExtract(read, { pages: 2, today: "2026-12-11", keepSourceText: false });
  assert.equal(x.title, "Renal function test");
  assert.equal(x.date, null, "a date after today is not trusted");
  assert.equal(x.facility, "Demo Lab");
  assert.deepEqual(
    x.lines.map((l) => [l.id, l.page, l.text, l.sourceText]),
    [
      ["l1", 2, "Creatinine 0.9 mg/dL", null],
      ["l2", 1, "Normal renal function", null],
    ],
  );
  assert.ok(RecordExtract.safeParse(x).success);
  const rec = cleanExtract(read, { pages: null, today: "2031-06-01", keepSourceText: true });
  assert.equal(rec.date, "2031-01-01");
  assert.equal(rec.lines[0]!.sourceText, "said");
  assert.equal(rec.lines[0]!.page, 4);
});

test("the item's text puts the report's conclusions first", () => {
  const x = cleanExtract(read, { pages: 2, today: "2026-12-11", keepSourceText: false });
  assert.equal(itemText(x), "Normal renal function\nCreatinine 0.9 mg/dL");
});

test("a transcript keeps each utterance and its English, in the scribe's format", () => {
  const lines = [
    { text: "முழங்கால் வலி  இருக்கு", english: "The knee hurts" },
    { text: "Take paracetamol 650 after food", english: "Take paracetamol 650 after food" },
    { text: "சரி", english: null },
  ];
  const text = transcriptText(lines);
  assert.equal(text, "முழங்கால் வலி இருக்கு\n[English: The knee hurts]\nTake paracetamol 650 after food\nசரி");
  assert.deepEqual(transcriptLines(text), [
    { text: "முழங்கால் வலி இருக்கு", english: "The knee hurts" },
    { text: "Take paracetamol 650 after food", english: null },
    { text: "சரி", english: null },
  ]);
  assert.deepEqual(transcriptLines(null), []);
});

const TRANSCRIPT = transcriptText([
  { text: "Doctor said take paracetamol 650 twice a day for five days", english: null },
  { text: "முழங்கால் வலிக்கு physiotherapy பண்ணுங்க", english: "Do physiotherapy for the knee pain" },
  { text: "Come back after two weeks", english: null },
]);

test("a summary line stays only if its quote was said and its numbers were said", () => {
  const lines = [
    extractLine({
      id: "l1",
      kind: "medicine",
      text: "Paracetamol 650 twice a day for 5 days",
      sourceText: "take paracetamol 650 twice a day for five days",
      medicine: { name: "Paracetamol", strength: "650", dose: null, frequency: "BD", duration: "5 days" },
    }),
    extractLine({
      id: "l2",
      kind: "advice",
      text: "Physiotherapy for the knee pain",
      sourceText: "முழங்கால் வலிக்கு physiotherapy பண்ணுங்க",
    }),
    extractLine({
      id: "l3",
      kind: "medicine",
      text: "Paracetamol 1000 three times a day",
      sourceText: "take paracetamol 650 twice a day",
    }),
    extractLine({
      id: "l4",
      kind: "diagnosis",
      text: "Osteoarthritis",
      sourceText: "the X-ray shows arthritis",
    }),
    extractLine({ id: "l5", kind: "follow_up", text: "Come back after 2 weeks", sourceText: null }),
    extractLine({
      id: "l6",
      kind: "follow_up",
      text: "Come back after 2 weeks",
      sourceText: "Come back after two weeks",
    }),
  ];
  const { kept, dropped } = groundRecordingLines(lines, TRANSCRIPT);
  assert.deepEqual(
    kept.map((l) => l.id),
    ["l1", "l2", "l6"],
  );
  assert.deepEqual(
    dropped.map((l) => l.id),
    ["l3", "l4", "l5"],
    "a number not said, words not said, no quote",
  );
});

test("an upload body: base64 only, within 6 MB", () => {
  const ok = { docType: "lab_report", mime: "image/jpeg", data: "QUJDREVGR0hJSktMTU5PUA==" };
  assert.equal(UploadInput.parse(ok).date, null);
  assert.ok(!UploadInput.safeParse({ ...ok, data: "not base64 at all!!" }).success);
  assert.ok(!UploadInput.safeParse({ ...ok, mime: "image/gif" }).success);
  assert.ok(!UploadInput.safeParse({ ...ok, data: "A".repeat(MAX_UPLOAD_BASE64 + 4) }).success);
  assert.equal(MAX_UPLOAD_BASE64, 8_000_000);
});

const llmLine = (part: Partial<LlmLine> & Pick<LlmLine, "kind" | "text">): LlmLine => ({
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
});

test("the LLM's answer becomes an extract: limits applied without cutting a value", () => {
  const raw: LlmExtract = {
    readable: true,
    docType: "prescription",
    title: "Prescription",
    date: "14/06/2025",
    facility: "Sri Lakshmi Clinic",
    author: "Dr S. Raghavan",
    lines: [
      llmLine({
        kind: "medicine",
        text: "Tab. Diclofenac 50 mg BD x 10 days",
        medicine: { name: "Diclofenac", strength: "50 mg", dose: null, frequency: "BD", duration: "10 days" },
      }),
      llmLine({
        kind: "lab_value",
        text: "Creatinine 0.9",
        test: "Creatinine",
        value: "x".repeat(41),
        page: 3,
      }),
      llmLine({ kind: "finding", text: "word ".repeat(150) }),
      llmLine({
        kind: "medicine",
        text: "Something",
        medicine: { name: "", strength: "1", dose: null, frequency: null, duration: null },
      }),
    ],
  };
  assert.ok(LlmExtract.safeParse(raw).success);
  const x = fromLlm(raw, { pages: 2, today: "2026-12-11", keepSourceText: false });
  assert.ok(RecordExtract.safeParse(x).success);
  assert.equal(x.date, null, "not an ISO date");
  assert.deepEqual(x.lines[0]!.medicine, {
    name: "Diclofenac",
    strength: "50 mg",
    dose: null,
    frequency: "BD",
    duration: "10 days",
  });
  assert.equal(x.lines[1]!.value, null, "a 41-character value is dropped, not cut");
  assert.equal(x.lines[1]!.test, "Creatinine");
  assert.equal(x.lines[1]!.page, 2, "within the file's pages");
  assert.equal(x.lines[2]!.text.length, 500);
  assert.ok(x.lines[2]!.text.endsWith("…"));
  assert.equal(x.lines[3]!.medicine, null, "a medicine without a name is no medicine");
  assert.deepEqual(
    x.lines.map((l) => l.id),
    ["l1", "l2", "l3", "l4"],
  );
});
