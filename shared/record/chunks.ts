import type { LangCode } from "../schemas/api.ts";
import type { RxItem, Vitals } from "../schemas/note.ts";
import type { SourceKey } from "../schemas/platform.ts";
import type { ExtractLine } from "../schemas/record-extract.ts";
import { amountText, frequencyLabel, timingLabel } from "../clinical/readback.ts";
import { sourceLabel, type LabelReader } from "./provenance.ts";
import { lineText, type RecordItem, type RecordView, type RecordVisit } from "./view.ts";
import { ITEM_SOURCE, itemLabel } from "./item-label.ts";

/**
 * Her record in small, citable pieces: each note field, prescription row,
 * transcript line, item text and extracted line is one chunk with its source label. The ask engine
 * retrieves and cites them; the brief's source dialog opens them. Chunks are built from what the audience may
 * see (`loadRecord`), so a doctor's chunks never hold a hidden entry.
 */

type ChunkKind =
  | "complaint"
  | "diagnosis"
  | "vitals"
  | "exam"
  | "findings"
  | "medicine"
  | "test"
  | "advice"
  | "referral"
  | "follow_up"
  | "mentioned"
  | "file"
  | "transcript"
  | "item_text"
  | "item_line";

export type Chunk = {
  /** Stable within her record: `v:<visitId>:<part>` or `i:<itemId>:<part>`. */
  id: string;
  sourceKey: SourceKey;
  label: string;
  /** YYYY-MM-DD */
  date: string | null;
  doctor: string | null;
  visitId?: string;
  itemId?: string;
  text: string;
  kind: ChunkKind;
};

/** A visit chunk's id: `part` is `cc`, `dx:<id>`, `vitals`, `exam:<id>`, `findings`, `rx:<id>`, `inv:<id>`,
 * `adv:<id>`, `ref`, `fu`, `mentioned`, `file` (her file, on her latest visit), or `t:<n>` for the n-th
 * transcript line (from 1). */
export const visitChunkId = (visitId: string, part: string): string => `v:${visitId}:${part}`;
/** An item chunk's id: `part` is `title`, `text:<n>`, or an extracted line's id. */
export const itemChunkId = (itemId: string, part: string): string => `i:${itemId}:${part}`;

/** Item text is cut into pieces of about this many characters, at sentence ends. */
const PIECE = 480;

const said = (text: string, sourceText: string): string => {
  const s = sourceText.trim();
  if (!s) return "";
  const norm = (x: string) =>
    x
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  return norm(s) === norm(text) || norm(text).includes(norm(s)) ? "" : ` Said: "${s}"`;
};

/** "Amlodipine 5 mg, 1 tablet, 1-0-0 (OD), for 30 days. Before breakfast" */
export function rxText(rx: RxItem): string {
  const parts = [[rx.generic ?? rx.drugSpoken, rx.strength].filter(Boolean).join(" ")];
  if (rx.dose) parts.push(rx.dose);
  if (rx.frequency || rx.pattern) parts.push(frequencyLabel(rx));
  if (rx.timing && rx.timing !== "any") parts.push(timingLabel(rx.timing).toLowerCase());
  if (rx.durationValue != null && rx.durationUnit)
    parts.push(`for ${amountText(rx.durationValue, rx.durationUnit)}`);
  else if (rx.frequency === "SOS") parts.push("when needed");
  return parts.join(", ") + (rx.instructions ? `. ${rx.instructions}` : "");
}

/** "BP 150/90 mmHg, pulse 84/min, …", or "" with no vitals. */
export function vitalsText(v: Vitals): string {
  const parts: string[] = [];
  if (v.bpSystolic != null && v.bpDiastolic != null) parts.push(`BP ${v.bpSystolic}/${v.bpDiastolic} mmHg`);
  if (v.pulse != null) parts.push(`pulse ${v.pulse}/min`);
  if (v.tempValue != null) parts.push(`temperature ${v.tempValue} °${v.tempUnit ?? "F"}`);
  if (v.spo2 != null) parts.push(`SpO2 ${v.spo2}%`);
  if (v.respRate != null) parts.push(`respiratory rate ${v.respRate}/min`);
  if (v.sugarMgDl != null)
    parts.push(
      `blood sugar${v.sugarType ? ` (${v.sugarType === "pp" ? "after food" : v.sugarType})` : ""} ${v.sugarMgDl} mg/dL`,
    );
  if (v.weightKg != null) parts.push(`weight ${v.weightKg} kg`);
  if (v.heightCm != null) parts.push(`height ${v.heightCm} cm`);
  return parts.join(", ");
}

/** An extracted line with its value, range and flag when the printed text leaves them out. */
export function extractLineText(l: ExtractLine): string {
  let text = l.text.trim();
  if (l.value && !text.includes(l.value)) text += ` ${l.value}${l.unit ? ` ${l.unit}` : ""}`;
  if (l.refRange && !text.includes(l.refRange)) text += ` (reference ${l.refRange})`;
  if (l.flag && l.flag !== "normal" && !new RegExp(`\\b${l.flag}\\b`, "i").test(text)) text += `, ${l.flag}`;
  return text;
}

/** Splits long text at sentence ends into pieces of about `size` characters. */
export function pieces(text: string, size = PIECE): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  if (clean.length <= size) return [clean];
  const sentences = clean.match(/[^.!?।]+[.!?।]*\s*/g) ?? [clean];
  const out: string[] = [];
  let cur = "";
  for (const s of sentences) {
    if (cur && cur.length + s.length > size) {
      out.push(cur.trim());
      cur = "";
    }
    cur += s;
    while (cur.length > size * 1.5) {
      out.push(cur.slice(0, size).trim());
      cur = cur.slice(size);
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function visitChunks(v: RecordVisit, lang: LangCode): Chunk[] {
  const meta = { doctor: v.doctor, date: v.date };
  const label = sourceLabel("doctor_confirmed", meta, lang).text;
  const base = {
    sourceKey: "doctor_confirmed" as const,
    label,
    date: v.date,
    doctor: v.doctor,
    visitId: v.id,
  };
  const out: Chunk[] = [];
  const add = (part: string, kind: ChunkKind, text: string) => {
    if (text.trim()) out.push({ ...base, id: visitChunkId(v.id, part), kind, text: text.trim() });
  };
  const n = v.note;
  if (n.chiefComplaint) add("cc", "complaint", `Chief complaint: ${n.chiefComplaint}`);
  for (const d of n.diagnosis) {
    const kind = d.kind === "final" ? "" : ` (${d.kind.replace("_", " ")})`;
    add(`dx:${d.id}`, "diagnosis", `Diagnosis${kind}: ${d.text}.${said(d.text, d.sourceText)}`);
  }
  const vitals = vitalsText(n.findings.vitals);
  if (vitals) add("vitals", "vitals", `Vitals: ${vitals}.`);
  for (const e of n.findings.exam) add(`exam:${e.id}`, "exam", `Examination (${e.system}): ${e.finding}`);
  if (n.findings.notes) add("findings", "findings", `Findings: ${n.findings.notes}`);
  for (const rx of n.plan.rx)
    add(`rx:${rx.id}`, "medicine", `Medicine: ${rxText(rx)}.${said(rxText(rx), rx.sourceText)}`);
  for (const t of n.plan.investigations) {
    const what = `${t.name}${t.specifics ? ` (${t.specifics})` : ""}${t.urgency === "urgent" ? ", urgent" : ""}`;
    add(`inv:${t.id}`, "test", `Test ordered: ${what}.${said(what, t.sourceText)}`);
  }
  for (const a of n.plan.advice)
    add(`adv:${a.id}`, "advice", `Advice: ${a.text}${said(a.text, a.sourceText)}`);
  const r = n.plan.referral;
  if (r) {
    const what = `to ${r.to}${r.reason ? `, ${r.reason}` : ""}`;
    add("ref", "referral", `Referral: ${what}.${said(what, r.sourceText)}`);
  }
  const f = n.plan.followUp;
  if (f) {
    const when = [
      f.afterValue != null && f.afterUnit ? `after ${amountText(f.afterValue, f.afterUnit)}` : "",
      f.condition ?? "",
    ]
      .filter(Boolean)
      .join(", ");
    add("fu", "follow_up", `Follow-up: ${when || "as said"}.${said(when, f.sourceText)}`);
  }
  const m = n.mentioned;
  const mentioned = [
    m.currentMeds.length ? `medicines she was taking: ${m.currentMeds.join(", ")}` : "",
    m.allergies.length ? `allergies: ${m.allergies.join(", ")}` : "",
    m.chronic.length ? `long-term conditions: ${m.chronic.join(", ")}` : "",
  ].filter(Boolean);
  if (mentioned.length) add("mentioned", "mentioned", `Mentioned in the visit: ${mentioned.join("; ")}.`);

  const tLabel = sourceLabel("transcript", meta, lang).text;
  v.transcript.forEach((l, i) => {
    const who =
      l.speaker === "doctor"
        ? "Doctor"
        : l.speaker === "patient"
          ? "Patient"
          : l.speaker === "companion"
            ? (l.label ?? "Companion") // someone with her, by relation as heard
            : "Other";
    const text = lineText(l);
    if (text)
      out.push({
        sourceKey: "transcript",
        label: tLabel,
        date: v.date,
        doctor: v.doctor,
        visitId: v.id,
        id: visitChunkId(v.id, `t:${i + 1}`),
        kind: "transcript",
        text: `${who}: ${text}`,
      });
  });
  return out;
}

function itemChunks(it: RecordItem, lang: LangCode, reader: LabelReader): Chunk[] {
  const key = ITEM_SOURCE[it.kind];
  const label = itemLabel(it, lang, reader).text;
  const base = { sourceKey: key, label, date: it.date, doctor: it.author, itemId: it.id };
  const out: Chunk[] = [];
  const text = pieces(it.text ?? "");
  if (text.length === 0 && !it.extract?.lines.length)
    out.push({ ...base, id: itemChunkId(it.id, "title"), kind: "item_text", text: it.title });
  text.forEach((p, i) =>
    out.push({
      ...base,
      id: itemChunkId(it.id, `text:${i + 1}`),
      kind: "item_text",
      text: i === 0 ? `${it.title}: ${p}` : p,
    }),
  );
  for (const l of it.extract?.lines ?? [])
    out.push({ ...base, id: itemChunkId(it.id, l.id), kind: "item_line", text: extractLineText(l) });
  return out;
}

/**
 * Her file (allergies, long-term conditions), as checked with her latest visible visit: the brief shows it
 * with that visit, so the ask engine cites it the same way.
 */
function fileChunks(record: RecordView, lang: LangCode): Chunk[] {
  const v = record.visits[0];
  const p = record.patient;
  const parts = [
    p.allergies.length ? `allergies: ${p.allergies.join(", ")}` : "",
    p.chronic.length ? `long-term conditions: ${p.chronic.join(", ")}` : "",
  ].filter(Boolean);
  if (!v || !parts.length) return [];
  return [
    {
      id: visitChunkId(v.id, "file"),
      sourceKey: "doctor_confirmed",
      label: sourceLabel("doctor_confirmed", { doctor: v.doctor, date: v.date }, lang).text,
      date: v.date,
      doctor: v.doctor,
      visitId: v.id,
      kind: "file",
      text: `On her file: ${parts.join("; ")}.`,
    },
  ];
}

/**
 * Every chunk of the record: her file, visits (newest first), then items; labels in `lang` (English for the
 * engine), for her or for the doctor she shares with ("her upload").
 */
export function chunksFor(
  record: RecordView,
  lang: LangCode = "en-IN",
  reader: LabelReader = "patient",
): Chunk[] {
  return [
    ...fileChunks(record, lang),
    ...record.visits.flatMap((v) => visitChunks(v, lang)),
    ...record.items.flatMap((i) => itemChunks(i, lang, reader)),
  ];
}
