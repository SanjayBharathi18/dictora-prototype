import { randomUUID } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import type { Db } from "../db/connection.ts";
import { nowIso } from "../db/repos.ts";
import { log } from "../log.ts";
import { sourceLabel } from "../../shared/record/provenance.ts";
import { extForMime, itemText, transcriptLines } from "../../shared/record/sources.ts";
import {
  DEMO_DOCS,
  demoDate,
  demoDocSvg,
  demoExtract,
  patientLine,
  type DemoDoc,
} from "../../shared/record/demo-files.ts";
import { ExtractMode, parseExtract, type RecordExtract } from "../../shared/schemas/record-extract.ts";
import { RecordItemKind, type SourceKey } from "../../shared/schemas/platform.ts";
import { LangCode } from "../../shared/schemas/api.ts";
import {
  SttKind,
  type DemoDocKey,
  type ItemSummary,
  type ItemView,
  type RecordingInfo,
} from "../../shared/schemas/sources.ts";

/**
 * Her record items as CH-11 keeps them (`record_item`, kinds upload, recording and abha), their files
 * under DATA_DIR and their recordings' progress (`recording_session`). Routes go through here; nothing
 * else in CH-11 writes these tables.
 *
 * Files: `record_item.file_path` is relative to DATA_DIR (`uploads/<itemId>.<ext>`). Every read resolves
 * it inside DATA_DIR and refuses a path that leaves it (contracts.md).
 */

export type ItemRow = {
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
  created_by: string | null;
  created_at: string;
};

export type NewItem = {
  id?: string;
  patientId: string;
  kind: RecordItemKind;
  title: string;
  date: string | null;
  source: string;
  author: string | null;
  filePath: string | null;
  mime: string | null;
  pages: number | null;
  text: string | null;
  extract: RecordExtract | null;
  extractMode: ExtractMode | null;
  demo: boolean;
  createdBy: string | null;
};

export type SessionRow = {
  id: string;
  patient_id: string;
  item_id: string;
  doctor_ok: string;
  consent_method: string;
  consent_transcript: string | null;
  consent_language: string;
  by_account: string;
  language: string;
  stt: string;
  doctor: string | null;
  place: string | null;
  status: "recording" | "done";
  last_seq: number;
  line_count: number;
  started_at: string;
  finished_at: string | null;
  duration_sec: number | null;
};

/** Which label a record item carries, by its kind: the same table as `server/platform/record.ts`. */
const ITEM_LABEL: Record<RecordItemKind, SourceKey> = {
  upload: "ai_read_upload",
  recording: "patient_recording",
  abha: "abha_demo",
  guest_note: "guest_note",
};

export const UPLOADS_DIR = "uploads";

const memRoots = new WeakMap<Db, string>();
let memParent: string | null = null;

/**
 * Where an install keeps its files: DATA_DIR, the folder of its database file (`openDb(DATA_DIR)` puts
 * `dictora.db` there). An in-memory database (the tests) gets its own temporary folder, all removed when
 * the process exits.
 */
export function dataRootOf(db: Db): string {
  if (db.name && db.name !== ":memory:") return dirname(db.name);
  let dir = memRoots.get(db);
  if (!dir) {
    if (!memParent) {
      const parent = mkdtempSync(join(tmpdir(), "dictora-files-"));
      process.once("exit", () => rmSync(parent, { recursive: true, force: true }));
      memParent = parent;
    }
    dir = mkdtempSync(join(memParent, "db-"));
    memRoots.set(db, dir);
  }
  return dir;
}

/** `uploads/<itemId>.<ext>`: the item id is the only name a file ever has. */
export function filePathFor(itemId: string, mime: string): string {
  return `${UPLOADS_DIR}/${itemId.replace(/[^A-Za-z0-9_-]/g, "_")}.${extForMime(mime)}`;
}

/** The absolute path of a stored file, or null when `rel` would leave the data folder. */
export function resolveInside(root: string, rel: string): string | null {
  if (!rel || rel.includes("\0") || isAbsolute(rel)) return null;
  const base = resolve(root);
  const abs = resolve(base, rel);
  return abs.startsWith(base + sep) ? abs : null;
}

export function writeItemFile(root: string, rel: string, bytes: Uint8Array | string): void {
  const abs = resolveInside(root, rel);
  if (!abs) throw new Error("A file path left the data folder.");
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, bytes, { mode: 0o600 });
}

export function readItemFile(root: string, rel: string): Buffer | null {
  const abs = resolveInside(root, rel);
  if (!abs) return null;
  try {
    return readFileSync(abs);
  } catch {
    return null;
  }
}

export function removeItemFile(root: string, rel: string | null): void {
  const abs = rel ? resolveInside(root, rel) : null;
  if (!abs) return;
  try {
    unlinkSync(abs);
  } catch {
    // already gone
  }
}

/** The names this module gives files: `ri-…` (uploads, demo files) and `abha-…` (ABHA demo records). */
const OWN_FILE = /^(ri|abha)-[A-Za-z0-9_-]+\.(jpg|png|webp|pdf|svg|bin)$/;

/**
 * Removes files no item points to any more: after a demo reset her photos go with her rows. Only names
 * this module makes are touched. Never throws.
 */
export function sweepFiles(db: Db, root: string): number {
  let removed = 0;
  try {
    const dir = join(root, UPLOADS_DIR);
    const used = new Set(
      (
        db.prepare("SELECT file_path FROM record_item WHERE file_path IS NOT NULL").all() as {
          file_path: string;
        }[]
      ).map((r) => r.file_path),
    );
    for (const name of readdirSync(dir)) {
      if (!OWN_FILE.test(name) || used.has(`${UPLOADS_DIR}/${name}`)) continue;
      removeItemFile(root, `${UPLOADS_DIR}/${name}`);
      removed++;
    }
  } catch {
    // no folder yet
  }
  return removed;
}

/** The demo document an item was made from, by its title and facility. */
export function demoDocOf(x: RecordExtract | null): DemoDoc | null {
  if (!x) return null;
  return Object.values(DEMO_DOCS).find((d) => d.title === x.title && d.facility === x.facility) ?? null;
}

/** Who a demo paper is printed for. */
export type PaperPatient = { name: string; ageYears: number | null; sex: string | null };

/** A demo document's paper, dated as its item and with her name and age on that date. */
export function demoPaper(doc: DemoDoc, date: string, patient: PaperPatient, today: string): string {
  return demoDocSvg(doc, { date, patient: patientLine(patient, date, today) });
}

/** Writes a demo item's paper; a failure is logged, never fatal (the file route makes it again). */
export function writeDemoPaper(root: string, rel: string, svg: string): void {
  try {
    writeItemFile(root, rel, svg);
  } catch (err) {
    log("warn", "demo_file_write_failed", { message: err instanceof Error ? err.message : String(err) });
  }
}

export function createItems(db: Db) {
  const s = {
    get: db.prepare("SELECT * FROM record_item WHERE id = ? AND patient_id = ?"),
    list: db.prepare("SELECT * FROM record_item WHERE patient_id = ?"),
    insert: db.prepare(
      `INSERT INTO record_item (id, patient_id, kind, title, item_date, source, author, file_path, mime, pages, text,
         extract_json, extract_mode, hidden, demo, created_by, created_at)
       VALUES (@id, @patient_id, @kind, @title, @item_date, @source, @author, @file_path, @mime, @pages, @text,
         @extract_json, @extract_mode, 0, @demo, @created_by, @created_at)`,
    ),
    uploads: db.prepare(
      "SELECT COUNT(*) AS n FROM record_item WHERE patient_id = ? AND kind = 'upload' AND demo = 0",
    ),
    session: db.prepare("SELECT * FROM recording_session WHERE item_id = ?"),
    openSessions: db.prepare(
      "SELECT * FROM recording_session WHERE patient_id = ? AND status = 'recording' ORDER BY started_at",
    ),
  };

  const items = {
    get(patientId: string, itemId: string): ItemRow | null {
      return (s.get.get(itemId, patientId) as ItemRow | undefined) ?? null;
    },
    /** Newest first; an undated item goes by when it was added (as the timeline does). */
    list(patientId: string): ItemRow[] {
      const at = (r: ItemRow) => `${r.item_date ?? r.created_at.slice(0, 10)}${r.created_at}`;
      return (s.list.all(patientId) as ItemRow[]).sort((a, b) => at(b).localeCompare(at(a)));
    },
    insert(x: NewItem): ItemRow {
      const id = x.id ?? `ri-${randomUUID()}`;
      s.insert.run({
        id,
        patient_id: x.patientId,
        kind: x.kind,
        title: x.title,
        item_date: x.date,
        source: x.source,
        author: x.author,
        file_path: x.filePath,
        mime: x.mime,
        pages: x.pages,
        text: x.text,
        extract_json: x.extract ? JSON.stringify(x.extract) : null,
        extract_mode: x.extractMode,
        demo: x.demo ? 1 : 0,
        created_by: x.createdBy,
        created_at: nowIso(),
      });
      return items.get(x.patientId, id)!;
    },
    /** Sets the given columns of one of her items. */
    update(
      patientId: string,
      itemId: string,
      patch: Partial<
        Pick<ItemRow, "title" | "item_date" | "author" | "text" | "extract_mode"> & {
          extract: RecordExtract | null;
        }
      >,
    ): ItemRow | null {
      const cols: string[] = [];
      const vals: unknown[] = [];
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined) continue;
        cols.push(`${k === "extract" ? "extract_json" : k} = ?`);
        vals.push(k === "extract" ? (v === null ? null : JSON.stringify(v)) : v);
      }
      if (cols.length)
        db.prepare(`UPDATE record_item SET ${cols.join(", ")} WHERE id = ? AND patient_id = ?`).run(
          ...vals,
          itemId,
          patientId,
        );
      return items.get(patientId, itemId);
    },
    remove(patientId: string, itemId: string): void {
      db.prepare("DELETE FROM record_item WHERE id = ? AND patient_id = ?").run(itemId, patientId);
    },
    /** Her own uploads (demo files don't count). */
    uploadCount(patientId: string): number {
      return (s.uploads.get(patientId) as { n: number }).n;
    },
    session(itemId: string): SessionRow | null {
      return (s.session.get(itemId) as SessionRow | undefined) ?? null;
    },
    openSessions(patientId: string): SessionRow[] {
      return s.openSessions.all(patientId) as SessionRow[];
    },
    /** Opens a recording: its item (no words yet) and its consent and progress, in one transaction. */
    startRecording(
      item: NewItem,
      x: {
        consentMethod: "voice" | "tap";
        consentTranscript: string | null;
        consentLanguage: string;
        byAccount: string;
        language: string;
        stt: SttKind;
        doctor: string | null;
        place: string | null;
      },
    ): ItemRow {
      return db.transaction(() => {
        const row = items.insert(item);
        db.prepare(
          `INSERT INTO recording_session (id, patient_id, item_id, doctor_ok, consent_method, consent_transcript,
             consent_language, by_account, language, stt, doctor, place, status, started_at)
           VALUES (?, ?, ?, 'tap', ?, ?, ?, ?, ?, ?, ?, ?, 'recording', ?)`,
        ).run(
          `rs-${randomUUID()}`,
          row.patient_id,
          row.id,
          x.consentMethod,
          x.consentTranscript,
          x.consentLanguage,
          x.byAccount,
          x.language,
          x.stt,
          x.doctor,
          x.place,
          nowIso(),
        );
        return row;
      })();
    },
    /** A batch of her words: the item's text grows, the batch number and the ways of hearing are kept. */
    appendWords(session: SessionRow, x: { seq: number; stt: SttKind; text: string; lines: number }): void {
      const stt = [...new Set([...sttList(session.stt), x.stt])].join(",");
      db.transaction(() => {
        db.prepare("UPDATE record_item SET text = ? WHERE id = ?").run(x.text, session.item_id);
        db.prepare(
          "UPDATE recording_session SET last_seq = ?, line_count = line_count + ?, stt = ? WHERE id = ?",
        ).run(x.seq, x.lines, stt, session.id);
      })();
    },
    /** The recording ended: no more words. */
    finishRecording(session: SessionRow, durationSec: number | null): void {
      db.prepare(
        "UPDATE recording_session SET status = 'done', finished_at = ?, duration_sec = ? WHERE id = ?",
      ).run(nowIso(), durationSec, session.id);
    },
  };
  return items;
}

export type Items = ReturnType<typeof createItems>;

const asMode = (v: string | null): ExtractMode | null => {
  const m = ExtractMode.safeParse(v);
  return m.success ? m.data : null;
};

/** The ways a recording's words were heard, from `recording_session.stt` ("cloud,browser"). */
export function sttList(stt: string): SttKind[] {
  return stt.split(",").flatMap((x) => {
    const k = SttKind.safeParse(x.trim());
    return k.success ? [k.data] : [];
  });
}

export function recordingInfo(s: SessionRow): RecordingInfo {
  const lang = LangCode.safeParse(s.language);
  return {
    status: s.status,
    stt: sttList(s.stt),
    language: lang.success ? lang.data : "en-IN",
    durationSec: s.duration_sec,
    lineCount: s.line_count,
    startedAt: s.started_at,
  };
}

/** Whether this item can be read (an upload of hers) or summarised (her finished recording) by the AI. */
export function readable(r: ItemRow, session: SessionRow | null): boolean {
  if (r.demo === 1) return false;
  if (r.kind === "upload") return Boolean(r.file_path);
  if (r.kind === "recording") return session?.status === "done" && Boolean(r.text?.trim());
  return false;
}

/**
 * One item as the patient app shows it, with its one source label (C19), the lines that were read
 * (only when read: live or demo) and, for a recording, its words.
 */
export function itemView(
  r: ItemRow,
  o: { lang: LangCode; serverCanRead: boolean; session: SessionRow | null },
): ItemView | null {
  const kind = RecordItemKind.safeParse(r.kind);
  if (!kind.success) return null;
  const extract = parseExtract(r.extract_json);
  const mode = asMode(r.extract_mode);
  const read = mode === "live" || mode === "demo";
  return {
    id: r.id,
    kind: kind.data,
    title: r.title,
    date: r.item_date,
    label: sourceLabel(
      ITEM_LABEL[kind.data],
      {
        doctor: r.author,
        hospital: r.source,
        date: r.item_date,
        ...(kind.data === "recording"
          ? { summarised: mode === "live" && (extract?.lines.length ?? 0) > 0 }
          : {}),
      },
      o.lang,
    ),
    facility: kind.data === "abha" || kind.data === "guest_note" ? r.source : (extract?.facility ?? null),
    author: r.author,
    hidden: r.hidden === 1,
    demo: r.demo === 1,
    extractMode: mode,
    docType: extract?.docType ?? null,
    lines: read ? (extract?.lines ?? []) : [],
    text: kind.data === "recording" ? null : r.text,
    transcript: kind.data === "recording" ? transcriptLines(r.text) : [],
    file: r.file_path
      ? {
          mime: r.mime ?? "application/octet-stream",
          pages: r.pages,
          url: `/api/me/patients/${encodeURIComponent(r.patient_id)}/items/${encodeURIComponent(r.id)}/file`,
        }
      : null,
    canRead: o.serverCanRead && readable(r, o.session) && mode !== "live",
    recording: o.session ? recordingInfo(o.session) : null,
    createdAt: r.created_at,
  };
}

/** The item without its lines and words, for lists. */
export function itemSummary(
  r: ItemRow,
  o: { lang: LangCode; serverCanRead: boolean; session: SessionRow | null },
): ItemSummary | null {
  const v = itemView(r, o);
  if (!v) return null;
  const { lines, text, transcript, ...rest } = v;
  return { ...rest, lineCount: v.kind === "recording" ? transcript.length : lines.length };
}

/**
 * A demo document as one of her items, pre-read (`extract_mode` demo, `demo` 1), with its paper written
 * under DATA_DIR: a picker file or a seeded paper is an upload, an ABHA record names its hospital as its
 * source (CH-09 builds the label "ABHA record (demo) · hospital · date" from it).
 */
export function addDemoItem(
  items: Items,
  root: string,
  o: {
    id?: string;
    key: DemoDocKey;
    patientId: string;
    patient: PaperPatient;
    createdBy: string | null;
    today: string;
  },
): ItemRow {
  const doc = DEMO_DOCS[o.key];
  const date = demoDate(doc, o.today);
  const extract = demoExtract(doc, o.today);
  const id = o.id ?? `ri-${randomUUID()}`;
  const rel = filePathFor(id, "image/svg+xml");
  writeDemoPaper(root, rel, demoPaper(doc, date, o.patient, o.today));
  return items.insert({
    id,
    patientId: o.patientId,
    kind: doc.kind,
    title: doc.title,
    date,
    source: doc.kind === "abha" ? doc.facility : "ai_read_upload",
    author: doc.author,
    filePath: rel,
    mime: "image/svg+xml",
    pages: 1,
    text: itemText(extract),
    extract,
    extractMode: "demo",
    demo: true,
    createdBy: o.createdBy,
  });
}
