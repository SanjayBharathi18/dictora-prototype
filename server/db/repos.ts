import { randomUUID, randomBytes } from "node:crypto";
import type { Db } from "./connection.ts";
import {
  Consent,
  type LangCode,
  type Patient,
  type PatientInput,
  type QueueRow,
  type QueueStats,
  type SegmentInput,
  type SegmentOut,
  type Visit,
  type VisitStatus,
} from "../../shared/schemas/api.ts";
import { ConsultationNote, emptyNote } from "../../shared/schemas/note.ts";
import { z } from "zod";
import { ApiError } from "../http.ts";
import { log } from "../log.ts";

type StoredNote = { note: ConsultationNote; version: number; locked: boolean };

export function nowIso(): string {
  return new Date().toISOString();
}

export function todayIst(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(date);
}

type PatientRow = {
  id: string;
  mrn: string;
  name: string;
  age_years: number | null;
  sex: "M" | "F" | "O" | null;
  phone: string | null;
  abha_number: string | null;
  preferred_language: string;
  allergies_json: string;
  chronic_json: string;
};

type VisitRow = {
  id: string;
  patient_id: string;
  visit_date: string;
  token_no: number;
  status: VisitStatus;
  arrived_at: string | null;
  started_at: string | null;
  confirmed_at: string | null;
  duration_seconds: number | null;
  consent_json: string | null;
  share_code: string | null;
  dispensed_at: string | null;
  teachback_at: string | null;
  hospital_id: string;
  doctor_id: string | null;
  hidden: number;
};

const StrList = z.array(z.string());

function toPatient(r: PatientRow): Patient {
  return {
    id: r.id,
    mrn: r.mrn,
    name: r.name,
    ageYears: r.age_years,
    sex: r.sex,
    phone: r.phone,
    abhaNumber: r.abha_number,
    preferredLanguage: r.preferred_language as LangCode,
    allergies: StrList.parse(JSON.parse(r.allergies_json)),
    chronic: StrList.parse(JSON.parse(r.chronic_json)),
  };
}

function toVisit(r: VisitRow): Visit {
  return {
    id: r.id,
    patientId: r.patient_id,
    visitDate: r.visit_date,
    tokenNo: r.token_no,
    status: r.status,
    arrivedAt: r.arrived_at,
    startedAt: r.started_at,
    confirmedAt: r.confirmed_at,
    durationSeconds: r.duration_seconds,
    consent: r.consent_json ? Consent.parse(JSON.parse(r.consent_json)) : null,
    shareCode: r.share_code,
    dispensedAt: r.dispensed_at,
    teachBackAt: r.teachback_at,
    hospitalId: r.hospital_id,
    doctorId: r.doctor_id,
    hidden: r.hidden === 1,
  };
}

/** The all-days queue lists the latest visits only, so it stays quick as a shared demo fills up (BUG-101). */
export const ALL_DAYS_MAX = 500;

export function createRepos(db: Db) {
  const patients = {
    get(id: string): Patient | null {
      const r = db.prepare("SELECT * FROM patient WHERE id = ?").get(id) as PatientRow | undefined;
      return r ? toPatient(r) : null;
    },
    create(input: PatientInput, id: string = randomUUID()): Patient {
      // The next MRN after the highest one, read and used in one write transaction: COUNT(*) + 1
      // gave a taken MRN once a row was deleted (BUG-081 h).
      db.transaction(() => {
        const top = db
          .prepare("SELECT MAX(CAST(SUBSTR(mrn, 4) AS INTEGER)) AS n FROM patient WHERE mrn LIKE 'DT-%'")
          .get() as { n: number | null };
        const mrn = `DT-${String((top.n ?? 0) + 1).padStart(6, "0")}`;
        const t = nowIso();
        db.prepare(
          `INSERT INTO patient (id, mrn, name, age_years, sex, phone, abha_number, preferred_language, allergies_json, chronic_json, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        ).run(
          id,
          mrn,
          input.name,
          input.ageYears,
          input.sex,
          input.phone,
          input.abhaNumber,
          input.preferredLanguage,
          JSON.stringify(input.allergies),
          JSON.stringify(input.chronic),
          t,
          t,
        );
      }).immediate();
      return patients.get(id)!;
    },
    update(id: string, patch: Partial<PatientInput>): Patient | null {
      const p = patients.get(id);
      if (!p) return null;
      const m = { ...p, ...patch } as Patient & Partial<PatientInput>;
      db.prepare(
        `UPDATE patient SET name=?, age_years=?, sex=?, phone=?, abha_number=?, preferred_language=?, allergies_json=?, chronic_json=?, updated_at=? WHERE id=?`,
      ).run(
        m.name,
        m.ageYears,
        m.sex,
        m.phone,
        m.abhaNumber,
        m.preferredLanguage,
        JSON.stringify(m.allergies),
        JSON.stringify(m.chronic),
        nowIso(),
        id,
      );
      return patients.get(id);
    },
    lookup(q: {
      phone: string | null;
      abha: string | null;
      name: string | null;
      age: number | null;
    }): Patient[] {
      if (q.phone) {
        const rows = db.prepare("SELECT * FROM patient WHERE phone = ?").all(q.phone) as PatientRow[];
        if (rows.length) return rows.map(toPatient);
      }
      if (q.abha) {
        const rows = db.prepare("SELECT * FROM patient WHERE abha_number = ?").all(q.abha) as PatientRow[];
        if (rows.length) return rows.map(toPatient);
      }
      if (q.name) {
        const rows = db
          .prepare("SELECT * FROM patient WHERE lower(name) = lower(?) OR lower(name) LIKE lower(?)")
          .all(q.name.trim(), q.name.trim() + " %") as PatientRow[];
        return rows
          .map(toPatient)
          .filter((p) => q.age == null || p.ageYears == null || Math.abs(p.ageYears - q.age) <= 2);
      }
      return [];
    },
  };

  const visits = {
    get(id: string): Visit | null {
      const r = db.prepare("SELECT * FROM visit WHERE id = ?").get(id) as VisitRow | undefined;
      return r ? toVisit(r) : null;
    },
    /**
     * The visit and its empty note, together or not at all (BUG-099). `at` is where and by whom
     * (CH-09); left out, the visit is at the default hospital with no doctor, as before.
     */
    create(
      patientId: string,
      tokenNo: number,
      date = todayIst(),
      id: string = randomUUID(),
      at: { hospitalId?: string; doctorId?: string | null } = {},
    ): Visit {
      db.transaction(() => {
        db.prepare(
          "INSERT INTO visit (id, patient_id, visit_date, token_no, status, arrived_at, hospital_id, doctor_id) VALUES (?,?,?,?, 'waiting', ?, ?, ?)",
        ).run(id, patientId, date, tokenNo, nowIso(), at.hospitalId ?? "h-default", at.doctorId ?? null);
        notes.init(id);
      })();
      return visits.get(id)!;
    },
    byToken(date: string, tokenNo: number): Visit | null {
      const r = db.prepare("SELECT * FROM visit WHERE visit_date = ? AND token_no = ?").get(date, tokenNo) as
        VisitRow | undefined;
      return r ? toVisit(r) : null;
    },
    /**
     * One day's visits by token, or (no date) the latest `limit` visits: newest day first, then by
     * token. Two queries, not one per row (BUG-101). With `hospitalId`, that hospital's only (CH-09);
     * "returning" means an earlier visit at the same hospital.
     */
    listByDate(date?: string, limit = ALL_DAYS_MAX, hospitalId?: string): QueueRow[] {
      const prior = `EXISTS (SELECT 1 FROM visit pv WHERE pv.patient_id = v.patient_id AND pv.hospital_id = v.hospital_id AND pv.visit_date < v.visit_date) AS prior`;
      const where = hospitalId ? "AND v.hospital_id = ?" : "";
      const scope = hospitalId ? [hospitalId] : [];
      const rows = (
        date
          ? db
              .prepare(
                `SELECT v.*, ${prior} FROM visit v WHERE v.visit_date = ? ${where} ORDER BY v.token_no`,
              )
              .all(date, ...scope)
          : db
              .prepare(
                `SELECT v.*, ${prior} FROM visit v WHERE 1 ${where} ORDER BY v.visit_date DESC, v.token_no LIMIT ?`,
              )
              .all(...scope, limit)
      ) as (VisitRow & { prior: number })[];
      const ids = [...new Set(rows.map((r) => r.patient_id))];
      const byId = new Map<string, Patient>();
      // In chunks: SQLite caps the number of "?" in one statement.
      for (let i = 0; i < ids.length; i += 500) {
        const chunk = ids.slice(i, i + 500);
        const found = db
          .prepare(`SELECT * FROM patient WHERE id IN (${chunk.map(() => "?").join(",")})`)
          .all(...chunk) as PatientRow[];
        for (const p of found) byId.set(p.id, toPatient(p));
      }
      return rows.flatMap((r) => {
        const patient = byId.get(r.patient_id);
        return patient ? [{ visit: toVisit(r), patient, returning: r.prior > 0 }] : [];
      });
    },
    /** How many visits there are in all (or at one hospital); the all-days list shows at most ALL_DAYS_MAX. */
    count(hospitalId?: string): number {
      return (
        (hospitalId
          ? db.prepare("SELECT COUNT(*) AS n FROM visit WHERE hospital_id = ?").get(hospitalId)
          : db.prepare("SELECT COUNT(*) AS n FROM visit").get()) as { n: number }
      ).n;
    },
    start(id: string): Visit | null {
      db.prepare(
        "UPDATE visit SET status = 'in_consultation', started_at = COALESCE(started_at, ?) WHERE id = ? AND status != 'done'",
      ).run(nowIso(), id);
      return visits.get(id);
    },
    setConsent(id: string, consent: z.infer<typeof Consent>): Visit | null {
      db.prepare("UPDATE visit SET consent_json = ? WHERE id = ?").run(JSON.stringify(consent), id);
      return visits.get(id);
    },
    /** `durationSeconds` is null for a visit that was never started (BUG-077). */
    confirm(id: string, at: string, durationSeconds: number | null): string {
      const code = randomBytes(8).toString("base64url").slice(0, 10);
      db.prepare(
        "UPDATE visit SET status = 'done', confirmed_at = ?, duration_seconds = ?, share_code = ? WHERE id = ?",
      ).run(at, durationSeconds, code, id);
      return code;
    },
    mark(id: string, field: "dispensed_at" | "teachback_at"): void {
      db.prepare(`UPDATE visit SET ${field} = COALESCE(${field}, ?) WHERE id = ?`).run(nowIso(), id);
    },
    byShareCode(code: string): Visit | null {
      const r = db.prepare("SELECT * FROM visit WHERE share_code = ?").get(code) as VisitRow | undefined;
      return r ? toVisit(r) : null;
    },
    /**
     * The latest confirmed visit before a day. With `hospitalId`, at that hospital only: a hospital
     * sees its own visits, and others only through the patient's share (B1, C18).
     */
    lastConfirmed(
      patientId: string,
      beforeDate: string,
      hospitalId?: string,
    ): { visit: Visit; note: ConsultationNote } | null {
      const r = (
        hospitalId
          ? db
              .prepare(
                "SELECT * FROM visit WHERE patient_id = ? AND status = 'done' AND visit_date < ? AND hospital_id = ? ORDER BY visit_date DESC LIMIT 1",
              )
              .get(patientId, beforeDate, hospitalId)
          : db
              .prepare(
                "SELECT * FROM visit WHERE patient_id = ? AND status = 'done' AND visit_date < ? ORDER BY visit_date DESC LIMIT 1",
              )
              .get(patientId, beforeDate)
      ) as VisitRow | undefined;
      if (!r) return null;
      const n = notes.tryGet(r.id);
      return n ? { visit: toVisit(r), note: n.note } : null;
    },
    /** Her confirmed visits at every hospital, newest first: her own record (CH-09.R4.1). */
    confirmedFor(patientId: string): Visit[] {
      return (
        db
          .prepare(
            "SELECT * FROM visit WHERE patient_id = ? AND status = 'done' ORDER BY visit_date DESC, confirmed_at DESC",
          )
          .all(patientId) as VisitRow[]
      ).map(toVisit);
    },
    /** She hides a visit from doctors she shares with, or shows it again (CH-09.R4.4). */
    setHidden(id: string, hidden: boolean): void {
      db.prepare("UPDATE visit SET hidden = ? WHERE id = ?").run(hidden ? 1 : 0, id);
    },
    /** A visit still waiting on an earlier day was never seen: it becomes a no-show (BUG-089). */
    sweepNoShows(today: string): number {
      return db
        .prepare("UPDATE visit SET status = 'no_show' WHERE status = 'waiting' AND visit_date < ?")
        .run(today).changes;
    },
    /** Every row of the visit, or none (BUG-099). */
    deleteVisit(id: string): void {
      db.transaction(() => {
        db.prepare("DELETE FROM nursing_task WHERE visit_id = ?").run(id);
        db.prepare("DELETE FROM transcript_segment WHERE visit_id = ?").run(id);
        db.prepare("DELETE FROM audit_event WHERE visit_id = ?").run(id);
        db.prepare("DELETE FROM note WHERE visit_id = ?").run(id);
        db.prepare("DELETE FROM visit WHERE id = ?").run(id);
      })();
    },
    /**
     * Stats for one day (at one hospital, when given). "minutesSavedToday" and "waiting" mean nothing
     * summed over all days (BUG-089).
     */
    stats(date: string, baselineSec: number, hospitalId?: string): QueueStats {
      // Counted in SQL: no patients loaded, no audit rows parsed in JavaScript (BUG-101).
      const where = hospitalId ? "AND hospital_id = ?" : "";
      const scope = hospitalId ? [hospitalId] : [];
      const rows = db
        .prepare(`SELECT status, duration_seconds FROM visit WHERE visit_date = ? ${where}`)
        .all(date, ...scope) as { status: string; duration_seconds: number | null }[];
      const done = rows.filter((r) => r.status === "done" && r.duration_seconds != null);
      const avg = done.length
        ? Math.round(done.reduce((s, r) => s + r.duration_seconds!, 0) / done.length)
        : null;
      const saved = done.reduce((s, r) => s + Math.max(0, baselineSec - r.duration_seconds!), 0) / 60;
      // Only live-AI fills: rules and demo fills are not AI output (BUG-081 e). A payload that is not
      // valid JSON counts as nothing, as before.
      const ev = db
        .prepare(
          `SELECT
             COALESCE(SUM(CASE WHEN a.type = 'ai_fill' THEN CAST(json_extract(a.payload_json, '$.items') AS REAL) END), 0) AS aiFilled,
             COALESCE(SUM(a.type = 'edit' AND json_type(a.payload_json, '$.aiFilled') = 'true'), 0) AS edits,
             COALESCE(SUM(a.type = 'dictation' AND json_extract(a.payload_json, '$.source') = 'wispr'), 0) AS wispr
           FROM audit_event a JOIN visit v ON v.id = a.visit_id
           WHERE v.visit_date = ? ${hospitalId ? "AND v.hospital_id = ?" : ""} AND a.type IN ('ai_fill', 'edit', 'dictation') AND json_valid(a.payload_json)`,
        )
        .get(date, ...scope) as { aiFilled: number; edits: number; wispr: number };
      const { aiFilled, edits, wispr } = ev;
      return {
        waiting: rows.filter((r) => r.status === "waiting").length,
        inConsultation: rows.filter((r) => r.status === "in_consultation").length,
        done: rows.filter((r) => r.status === "done").length,
        avgConsultSec: avg,
        minutesSavedToday: Math.round(saved),
        aiEditRate: aiFilled ? Math.min(1, edits / aiFilled) : null,
        wisprDictations: wispr,
      };
    },
  };

  const notes = {
    init(visitId: string): void {
      db.prepare(
        "INSERT OR IGNORE INTO note (visit_id, data_json, version, locked, updated_at) VALUES (?,?,1,0,?)",
      ).run(visitId, JSON.stringify(emptyNote()), nowIso());
    },
    /**
     * One visit's note. A stored note that no longer fits the schema answers 500 "note_corrupt" for
     * that visit only; it is logged with the failing paths, never the content (BUG-100).
     */
    get(visitId: string): StoredNote | null {
      const r = notes.read(visitId);
      if (r === "corrupt")
        throw new ApiError(
          500,
          "note_corrupt",
          "This visit's note can't be read.",
          "Other visits are fine. Tell the team the token number of this visit.",
        );
      return r;
    },
    /** Like get(), but a corrupt note gives null, so one bad row can't break a list (BUG-100). */
    tryGet(visitId: string): StoredNote | null {
      const r = notes.read(visitId);
      return r === "corrupt" ? null : r;
    },
    read(visitId: string): StoredNote | null | "corrupt" {
      const r = db.prepare("SELECT * FROM note WHERE visit_id = ?").get(visitId) as
        { data_json: string; version: number; locked: number } | undefined;
      if (!r) return null;
      let data: unknown;
      try {
        data = JSON.parse(r.data_json);
      } catch {
        data = undefined;
      }
      const parsed = ConsultationNote.safeParse(data);
      if (!parsed.success) {
        log("error", "note_corrupt", {
          visitId,
          issues: parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "(root)"}: ${i.code}`),
        });
        return "corrupt";
      }
      return { note: parsed.data, version: r.version, locked: r.locked === 1 };
    },
    put(
      visitId: string,
      note: ConsultationNote,
      version: number,
    ): { ok: true; version: number } | { ok: false; reason: "conflict" | "locked" | "missing" } {
      const cur = db.prepare("SELECT locked FROM note WHERE visit_id = ?").get(visitId) as
        { locked: number } | undefined;
      if (!cur) return { ok: false, reason: "missing" };
      if (cur.locked === 1) return { ok: false, reason: "locked" };
      const res = db
        .prepare(
          "UPDATE note SET data_json = ?, version = version + 1, updated_at = ? WHERE visit_id = ? AND version = ? AND locked = 0",
        )
        .run(JSON.stringify(note), nowIso(), visitId, version);
      if (res.changes === 0) return { ok: false, reason: "conflict" };
      return { ok: true, version: version + 1 };
    },
    forcePut(visitId: string, note: ConsultationNote, lock = false): void {
      db.prepare(
        "UPDATE note SET data_json = ?, version = version + 1, locked = ?, updated_at = ? WHERE visit_id = ?",
      ).run(JSON.stringify(note), lock ? 1 : 0, nowIso(), visitId);
    },
    /**
     * Keeps one language's patient instructions in a confirmed note. The note is read again inside
     * the write, so languages made at the same time are all kept (BUG-099).
     */
    cacheInstructions(visitId: string, language: LangCode, text: string): void {
      db.transaction(() => {
        const cur = notes.tryGet(visitId);
        if (!cur?.locked) return;
        const patientInstructions = { ...cur.note.patientInstructions, [language]: text };
        notes.forcePut(visitId, { ...cur.note, patientInstructions }, true);
      })();
    },
  };

  const segments = {
    add(visitId: string, s: SegmentInput): void {
      db.prepare(
        "INSERT INTO transcript_segment (id, visit_id, stage, speaker, lang, text, english, source, confidence, at) VALUES (?,?,?,?,?,?,?,?,?,?)",
      ).run(
        randomUUID(),
        visitId,
        s.stage,
        s.speaker,
        s.lang,
        s.text,
        s.english ?? null,
        s.source,
        s.confidence,
        s.at,
      );
    },
    /** The visit's transcript, oldest first, so a reloaded consult page can show it again (BUG-022). */
    list(visitId: string): SegmentOut[] {
      return db
        .prepare(
          "SELECT speaker, lang, text, english, source, at FROM transcript_segment WHERE visit_id = ? ORDER BY at, rowid",
        )
        .all(visitId) as SegmentOut[];
    },
    /** A batch of segments, stored whole or not at all (BUG-099). */
    addMany(visitId: string, list: SegmentInput[]): void {
      db.transaction(() => {
        for (const s of list) segments.add(visitId, s);
      })();
    },
  };

  const audit = {
    add(visitId: string | null, type: string, payload: Record<string, unknown> = {}, actor = "doctor"): void {
      db.prepare(
        "INSERT INTO audit_event (id, visit_id, actor, type, payload_json, at) VALUES (?,?,?,?,?,?)",
      ).run(randomUUID(), visitId, actor, type, JSON.stringify(payload), nowIso());
    },
  };

  const nursing = {
    create(visitId: string, orderId: string, summary: string): void {
      db.prepare(
        "INSERT OR IGNORE INTO nursing_task (id, visit_id, order_id, summary, status, created_at) VALUES (?,?,?,?, 'pending', ?)",
      ).run(randomUUID(), visitId, orderId, summary, nowIso());
    },
    /** One day's tasks (at one hospital, when given), newest first. */
    list(
      date: string,
      hospitalId?: string,
    ): {
      id: string;
      visitId: string;
      summary: string;
      status: string;
      doneBy: string | null;
      doneAt: string | null;
      createdAt: string;
    }[] {
      return (
        db
          .prepare(
            `SELECT t.* FROM nursing_task t JOIN visit v ON v.id = t.visit_id WHERE v.visit_date = ? ${hospitalId ? "AND v.hospital_id = ?" : ""} ORDER BY t.created_at DESC`,
          )
          .all(date, ...(hospitalId ? [hospitalId] : [])) as {
          id: string;
          visit_id: string;
          summary: string;
          status: string;
          done_by: string | null;
          done_at: string | null;
          created_at: string;
        }[]
      ).map((r) => ({
        id: r.id,
        visitId: r.visit_id,
        summary: r.summary,
        status: r.status,
        doneBy: r.done_by,
        doneAt: r.done_at,
        createdAt: r.created_at,
      }));
    },
    exists(id: string): boolean {
      return db.prepare("SELECT 1 FROM nursing_task WHERE id = ?").get(id) !== undefined;
    },
    done(id: string, by: string): boolean {
      return (
        db
          .prepare(
            "UPDATE nursing_task SET status = 'done', done_by = ?, done_at = ? WHERE id = ? AND status = 'pending'",
          )
          .run(by, nowIso(), id).changes > 0
      );
    },
  };

  const idempotency = {
    get(key: string): unknown | null {
      const r = db.prepare("SELECT response_json FROM idempotency WHERE key = ?").get(key) as
        { response_json: string } | undefined;
      return r ? JSON.parse(r.response_json) : null;
    },
    put(key: string, response: unknown): void {
      db.prepare("INSERT OR REPLACE INTO idempotency (key, response_json, at) VALUES (?,?,?)").run(
        key,
        JSON.stringify(response),
        nowIso(),
      );
    },
  };

  return { patients, visits, notes, segments, audit, nursing, idempotency, db };
}

export type Repos = ReturnType<typeof createRepos>;
