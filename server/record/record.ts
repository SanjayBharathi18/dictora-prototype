import { realpathSync } from "node:fs";
import { isAbsolute, resolve, sep } from "node:path";
import type { Deps } from "../http.ts";
import { createHospitals } from "../platform/hospitals.ts";
import { rxDisplayName } from "../../shared/clinical/readback.ts";
import { sourceLabel } from "../../shared/record/provenance.ts";
import {
  ITEM_SOURCE,
  itemDay,
  type RecordItem,
  type RecordView,
  type RecordVisit,
} from "../../shared/record/view.ts";
import type { LangCode } from "../../shared/schemas/api.ts";
import type { AskAudience } from "../../shared/schemas/ask.ts";
import { RecordItemKind, type TimelineEntry } from "../../shared/schemas/platform.ts";
import { ExtractMode, parseExtract } from "../../shared/schemas/record-extract.ts";
import type { SharedItem, SharedVisit } from "../../shared/schemas/record.ts";

/**
 * Her record for one audience (CH-10.R2): her confirmed visits at every hospital and her record items, newest
 * first. For a doctor she shares with (`doctor`), hidden visits and items are left out and only counted; for
 * herself (`patient`, her own assistant) nothing is left out. Everything the doctor side shows, retrieves or
 * summarises is built from this one load, so the hidden rule lives in one place.
 */

type ItemRow = {
  id: string;
  patient_id: string;
  kind: string;
  title: string;
  item_date: string | null;
  source: string;
  author: string | null;
  file_path: string | null;
  mime: string | null;
  pages: number | null;
  text: string | null;
  extract_json: string | null;
  extract_mode: string | null;
  hidden: number;
  demo: number;
  created_at: string;
};

export function loadRecord(d: Deps, patientId: string, audience: AskAudience): RecordView | null {
  const p = d.repos.patients.get(patientId);
  if (!p) return null;
  const hospitals = createHospitals(d.db);
  let hiddenCount = 0;
  const visits: RecordVisit[] = [];
  for (const v of d.repos.visits.confirmedFor(patientId)) {
    const n = d.repos.notes.tryGet(v.id);
    if (!n?.locked) continue; // not confirmed, or unreadable (logged by the repo)
    if (v.hidden && audience === "doctor") {
      hiddenCount++;
      continue;
    }
    const { hospital, doctor } = hospitals.forVisit(v);
    visits.push({
      id: v.id,
      date: v.visitDate,
      confirmedAt: v.confirmedAt,
      hospitalId: v.hospitalId,
      hospital: hospital?.name ?? null,
      department: hospital?.department ?? null,
      doctorId: doctor?.id ?? null,
      doctor: doctor?.name ?? null,
      specialty: doctor?.specialty ?? null,
      hidden: v.hidden,
      demo: hospital?.demo ?? true,
      noteVersion: n.version,
      note: n.note,
      transcript: d.repos.segments
        .list(v.id)
        .map((s) => ({ speaker: s.speaker, lang: s.lang, text: s.text, english: s.english, at: s.at })),
    });
  }
  const items: RecordItem[] = [];
  for (const r of d.db
    .prepare("SELECT * FROM record_item WHERE patient_id = ?")
    .all(patientId) as ItemRow[]) {
    const kind = RecordItemKind.safeParse(r.kind);
    if (!kind.success) continue;
    if (r.hidden === 1 && audience === "doctor") {
      hiddenCount++;
      continue;
    }
    const mode = ExtractMode.safeParse(r.extract_mode);
    items.push({
      id: r.id,
      kind: kind.data,
      title: r.title,
      date: r.item_date,
      createdAt: r.created_at,
      source: r.source,
      author: r.author,
      text: r.text,
      extract: parseExtract(r.extract_json),
      extractMode: mode.success ? mode.data : null,
      hasFile: !!r.file_path,
      mime: r.mime,
      pages: r.pages,
      hidden: r.hidden === 1,
      demo: r.demo === 1,
    });
  }
  items.sort((a, b) => itemDay(b).localeCompare(itemDay(a)) || b.createdAt.localeCompare(a.createdAt));
  return {
    patient: {
      id: p.id,
      name: p.name,
      ageYears: p.ageYears,
      sex: p.sex,
      language: p.preferredLanguage,
      allergies: p.allergies,
      chronic: p.chronic,
    },
    visits,
    items,
    hiddenCount,
  };
}

const SUMMARY_MAX = 140;

/** The record as timeline entries, newest first, each with its one label (as in her own timeline, R4.1). */
export function timelineOf(record: RecordView, lang: LangCode = "en-IN"): TimelineEntry[] {
  const visits = record.visits.map((v) => {
    const diagnoses = v.note.diagnosis.map((x) => x.text);
    const e: TimelineEntry = {
      type: "visit",
      id: v.id,
      date: v.date,
      title: diagnoses.join("; ") || v.note.chiefComplaint || "",
      hospital: v.hospital,
      doctor: v.doctor,
      label: sourceLabel("doctor_confirmed", { doctor: v.doctor, date: v.date }, lang),
      summary: v.note.plan.rx.map((x) => [rxDisplayName(x), x.strength].filter(Boolean).join(" ")).join(", "),
      hidden: v.hidden,
      demo: v.demo,
      diagnoses,
      rxCount: v.note.plan.rx.length,
      kind: null,
    };
    return { e, at: `${v.date}${v.confirmedAt ?? ""}` };
  });
  const items = record.items.map((it) => {
    const text = (it.text ?? "").trim();
    const e: TimelineEntry = {
      type: "item",
      id: it.id,
      date: it.date,
      title: it.title,
      hospital: it.kind === "upload" || it.kind === "recording" ? null : it.source,
      doctor: it.author,
      label: sourceLabel(
        ITEM_SOURCE[it.kind],
        { doctor: it.author, hospital: it.source, date: it.date },
        lang,
      ),
      summary: text.length > SUMMARY_MAX ? `${text.slice(0, SUMMARY_MAX - 1)}…` : text,
      hidden: it.hidden,
      demo: it.demo,
      diagnoses: [],
      rxCount: 0,
      kind: it.kind,
    };
    return { e, at: itemDay(it) };
  });
  return [...visits, ...items].sort((a, b) => b.at.localeCompare(a.at)).map((x) => x.e);
}

/** One visit for the doctor she shares with: the note as confirmed and the transcript, with labels (R2.3). */
export function sharedVisit(
  record: RecordView,
  visitId: string,
  lang: LangCode = "en-IN",
): SharedVisit | null {
  const v = record.visits.find((x) => x.id === visitId);
  if (!v) return null;
  const meta = { doctor: v.doctor, date: v.date };
  return {
    id: v.id,
    date: v.date,
    hospital: v.hospital,
    department: v.department,
    doctor: v.doctor,
    specialty: v.specialty,
    label: sourceLabel("doctor_confirmed", meta, lang),
    transcriptLabel: sourceLabel("transcript", meta, lang),
    demo: v.demo,
    chiefComplaint: v.note.chiefComplaint,
    findings: v.note.findings,
    diagnosis: v.note.diagnosis,
    plan: v.note.plan,
    mentioned: v.note.mentioned,
    transcript: v.transcript,
  };
}

/** Types a browser may show inline; anything else downloads (never inline HTML or SVG). */
const INLINE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"]);

export function inlineType(mime: string | null): string | null {
  const m = (mime ?? "").toLowerCase().split(";")[0]!.trim();
  return INLINE_TYPES.has(m) ? m : null;
}

/** One record item for the doctor: its text, extracted lines and whether there is a file (R2.3). */
export function sharedItem(record: RecordView, itemId: string, lang: LangCode = "en-IN"): SharedItem | null {
  const it = record.items.find((x) => x.id === itemId);
  if (!it) return null;
  return {
    id: it.id,
    kind: it.kind,
    title: it.title,
    date: it.date,
    source: it.source,
    author: it.author,
    label: sourceLabel(ITEM_SOURCE[it.kind], { doctor: it.author, hospital: it.source, date: it.date }, lang),
    text: it.text,
    extract: it.extract,
    extractMode: it.extractMode,
    file: it.hasFile ? { mime: it.mime, pages: it.pages, inline: inlineType(it.mime) !== null } : null,
    demo: it.demo,
  };
}

/**
 * A `record_item.file_path` (relative to `DATA_DIR`) as a real path inside `DATA_DIR`, or null: absolute
 * paths, `..`, and symlinks that lead out are refused, and so is a missing file (contracts.md).
 */
export function resolveDataFile(dataDir: string, rel: string | null): string | null {
  if (!rel || isAbsolute(rel) || rel.includes("\0") || dataDir === ":memory:") return null;
  try {
    const root = realpathSync(resolve(dataDir));
    const full = resolve(root, rel);
    if (!full.startsWith(root + sep)) return null;
    const real = realpathSync(full);
    return real.startsWith(root + sep) ? real : null;
  } catch {
    return null;
  }
}

/** The stored file of one of her items: its relative path and type, or null. */
export function itemFileRow(
  d: Deps,
  patientId: string,
  itemId: string,
): { path: string | null; mime: string | null } | null {
  const r = d.db
    .prepare("SELECT file_path, mime FROM record_item WHERE id = ? AND patient_id = ?")
    .get(itemId, patientId) as { file_path: string | null; mime: string | null } | undefined;
  return r ? { path: r.file_path, mime: r.mime } : null;
}
