import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/connection.ts";
import { nowIso } from "../db/repos.ts";
import { LangCode } from "../../shared/schemas/api.ts";
import {
  AnswerKind,
  EmergencyKind,
  Intent,
  MessageKind,
  ThreadSource,
  type ThreadMessage,
} from "../../shared/schemas/patient.ts";

/**
 * Her thread with the assistant (CH-12), one `thread_message` row per message. Rows ↔ `ThreadMessage`; stored
 * JSON is checked on read, so one bad row reads as empty sources instead of breaking the page.
 */

/** What a row keeps besides its columns. Unknown keys are dropped on read. */
export const Meta = z.object({
  answerKind: AnswerKind.optional(),
  emergency: EmergencyKind.optional(),
  /** How the English of a question was made: speech, llm, stt, demo. */
  englishVia: z.string().optional(),
  /** voice / tap / typed, for questions and feelings; voice / wispr / typed for doctor replies. */
  method: z.string().optional(),
  topicId: z.string().optional(),
  /** A general English topic term from the LLM (education, no saved topic): the only words a search may send. */
  topicTerm: z.string().optional(),
});
export type Meta = z.infer<typeof Meta>;

export type NewMessage = {
  patientId: string;
  kind: MessageKind;
  parentId?: string | null;
  byAccount?: string | null;
  doctorId?: string | null;
  visitId?: string | null;
  lang: LangCode;
  text: string;
  english?: string | null;
  translated?: string | null;
  backTranslation?: string | null;
  intent?: Intent | null;
  mode?: string | null;
  status?: string | null;
  sources?: ThreadSource[];
  meta?: Meta;
  demo?: boolean;
  at?: string;
};

export type ThreadRow = {
  id: string;
  patient_id: string;
  kind: string;
  parent_id: string | null;
  by_account: string | null;
  doctor_id: string | null;
  visit_id: string | null;
  lang: string;
  text: string;
  english: string | null;
  translated: string | null;
  back_translation: string | null;
  intent: string | null;
  mode: string | null;
  status: string | null;
  sources_json: string;
  meta_json: string;
  demo: number;
  created_at: string;
  seen_at: string | null;
  doctor_name: string | null;
  by_role: string | null;
  by_relation: string | null;
};

const SELECT = `SELECT m.*, d.name AS doctor_name, ap.role AS by_role, ap.relation AS by_relation
  FROM thread_message m
  LEFT JOIN doctor d ON d.id = m.doctor_id
  LEFT JOIN account_patient ap ON ap.account_id = m.by_account AND ap.patient_id = m.patient_id`;

function json(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function parseSources(text: string): ThreadSource[] {
  const raw = json(text);
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((s) => {
    const r = ThreadSource.safeParse(s);
    return r.success ? [r.data] : [];
  });
}

export function parseMeta(text: string): Meta {
  const r = Meta.safeParse(json(text));
  return r.success ? r.data : {};
}

const orNull = <T>(schema: z.ZodType<T>, v: unknown): T | null => {
  const r = schema.safeParse(v);
  return r.success ? r.data : null;
};

export function toMessage(r: ThreadRow): ThreadMessage {
  const meta = parseMeta(r.meta_json);
  return {
    id: r.id,
    kind: orNull(MessageKind, r.kind) ?? "answer",
    parentId: r.parent_id,
    at: r.created_at,
    lang: orNull(LangCode, r.lang) ?? "en-IN",
    text: r.text,
    english: r.english,
    translated: r.translated,
    backTranslation: r.back_translation,
    intent: orNull(Intent, r.intent),
    mode: r.mode,
    status: r.status,
    sources: parseSources(r.sources_json),
    answerKind: meta.answerKind ?? null,
    emergency: meta.emergency ?? null,
    doctor: r.doctor_id ? { id: r.doctor_id, name: r.doctor_name ?? r.doctor_id } : null,
    by: r.by_account
      ? { accountId: r.by_account, self: r.by_role !== "family", relation: r.by_relation }
      : null,
    seen: r.seen_at !== null,
    demo: r.demo === 1,
  };
}

export function createThread(db: Db) {
  const thread = {
    add(m: NewMessage): ThreadMessage {
      const id = randomUUID();
      db.prepare(
        `INSERT INTO thread_message (id, patient_id, kind, parent_id, by_account, doctor_id, visit_id, lang, text,
           english, translated, back_translation, intent, mode, status, sources_json, meta_json, demo, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        m.patientId,
        m.kind,
        m.parentId ?? null,
        m.byAccount ?? null,
        m.doctorId ?? null,
        m.visitId ?? null,
        m.lang,
        m.text,
        m.english ?? null,
        m.translated ?? null,
        m.backTranslation ?? null,
        m.intent ?? null,
        m.mode ?? null,
        m.status ?? null,
        JSON.stringify(m.sources ?? []),
        JSON.stringify(m.meta ?? {}),
        m.demo ? 1 : 0,
        m.at ?? nowIso(),
      );
      return thread.get(id)!;
    },
    row(id: string): ThreadRow | null {
      return (db.prepare(`${SELECT} WHERE m.id = ?`).get(id) as ThreadRow | undefined) ?? null;
    },
    get(id: string): ThreadMessage | null {
      const r = thread.row(id);
      return r ? toMessage(r) : null;
    },
    /** One of her messages, or null when it is not hers. */
    ofPatient(patientId: string, id: string): ThreadMessage | null {
      const r = thread.row(id);
      return r && r.patient_id === patientId ? toMessage(r) : null;
    },
    /** Her whole thread, oldest first. */
    list(patientId: string): ThreadMessage[] {
      return (
        db
          .prepare(`${SELECT} WHERE m.patient_id = ? ORDER BY m.created_at, m.rowid`)
          .all(patientId) as ThreadRow[]
      ).map(toMessage);
    },
    /** The messages that answer or follow one message, oldest first. */
    children(parentId: string, kind?: MessageKind): ThreadMessage[] {
      return (
        db
          .prepare(
            `${SELECT} WHERE m.parent_id = ? ${kind ? "AND m.kind = ?" : ""} ORDER BY m.created_at, m.rowid`,
          )
          .all(...(kind ? [parentId, kind] : [parentId])) as ThreadRow[]
      ).map(toMessage);
    },
    /** Rows of one kind since a time (ISO), oldest first: for "since last visit". */
    since(patientId: string, kinds: MessageKind[], sinceIso: string): ThreadMessage[] {
      return (
        db
          .prepare(
            `${SELECT} WHERE m.patient_id = ? AND m.kind IN (${kinds.map(() => "?").join(",")}) AND m.created_at >= ?
             ORDER BY m.created_at, m.rowid`,
          )
          .all(patientId, ...kinds, sinceIso) as ThreadRow[]
      ).map(toMessage);
    },
    setStatus(id: string, status: string): void {
      db.prepare("UPDATE thread_message SET status = ? WHERE id = ?").run(status, id);
    },
    markSeen(id: string): void {
      db.prepare("UPDATE thread_message SET seen_at = COALESCE(seen_at, ?) WHERE id = ?").run(nowIso(), id);
    },
  };
  return thread;
}

export type Thread = ReturnType<typeof createThread>;
