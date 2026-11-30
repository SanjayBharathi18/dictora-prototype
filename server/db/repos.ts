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
  type Visit,
  type VisitStatus,
} from "../../shared/schemas/api.ts";
import { ConsultationNote, emptyNote } from "../../shared/schemas/note.ts";
import { z } from "zod";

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
  };
}

export function createRepos(db: Db) {
  const patients = {
    get(id: string): Patient | null {
      const r = db.prepare("SELECT * FROM patient WHERE id = ?").get(id) as PatientRow | undefined;
      return r ? toPatient(r) : null;
    },
    create(input: PatientInput, id = randomUUID()): Patient {
      const n = (db.prepare("SELECT COUNT(*) AS n FROM patient").get() as { n: number }).n + 1;
      const mrn = `DT-${String(n).padStart(6, "0")}`;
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
    create(patientId: string, tokenNo: number, date = todayIst(), id = randomUUID()): Visit {
      db.prepare(
        "INSERT INTO visit (id, patient_id, visit_date, token_no, status, arrived_at) VALUES (?,?,?,?, 'waiting', ?)",
      ).run(id, patientId, date, tokenNo, nowIso());
      notes.init(id);
      return visits.get(id)!;
    },
    byToken(date: string, tokenNo: number): Visit | null {
      const r = db.prepare("SELECT * FROM visit WHERE visit_date = ? AND token_no = ?").get(date, tokenNo) as
        VisitRow | undefined;
      return r ? toVisit(r) : null;
    },
    /** One day's visits by token, or (no date) every visit: newest day first, then by token. */
    listByDate(date?: string): QueueRow[] {
      const prior = `(SELECT COUNT(*) FROM visit pv WHERE pv.patient_id = v.patient_id AND pv.visit_date < v.visit_date) AS prior`;
      const rows = (
        date
          ? db
              .prepare(`SELECT v.*, ${prior} FROM visit v WHERE v.visit_date = ? ORDER BY v.token_no`)
              .all(date)
          : db.prepare(`SELECT v.*, ${prior} FROM visit v ORDER BY v.visit_date DESC, v.token_no`).all()
      ) as (VisitRow & { prior: number })[];
      return rows.map((r) => ({
        visit: toVisit(r),
        patient: patients.get(r.patient_id)!,
        returning: r.prior > 0,
      }));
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
    confirm(id: string, at: string, durationSeconds: number): string {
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
    lastConfirmed(patientId: string, beforeDate: string): { visit: Visit; note: ConsultationNote } | null {
      const r = db
        .prepare(
          "SELECT * FROM visit WHERE patient_id = ? AND status = 'done' AND visit_date < ? ORDER BY visit_date DESC LIMIT 1",
        )
        .get(patientId, beforeDate) as VisitRow | undefined;
      if (!r) return null;
      const n = notes.get(r.id);
      return n ? { visit: toVisit(r), note: n.note } : null;
    },
    deleteVisit(id: string): void {
      db.prepare("DELETE FROM nursing_task WHERE visit_id = ?").run(id);
      db.prepare("DELETE FROM transcript_segment WHERE visit_id = ?").run(id);
      db.prepare("DELETE FROM audit_event WHERE visit_id = ?").run(id);
      db.prepare("DELETE FROM note WHERE visit_id = ?").run(id);
      db.prepare("DELETE FROM visit WHERE id = ?").run(id);
    },
    stats(date: string | undefined, baselineSec: number): QueueStats {
      const rows = visits.listByDate(date);
      const done = rows.filter((r) => r.visit.status === "done" && r.visit.durationSeconds != null);
      const avg = done.length
        ? Math.round(done.reduce((s, r) => s + r.visit.durationSeconds!, 0) / done.length)
        : null;
      const saved = done.reduce((s, r) => s + Math.max(0, baselineSec - r.visit.durationSeconds!), 0) / 60;
      const ids = rows.map((r) => r.visit.id);
      let aiFilled = 0;
      let edits = 0;
      let wispr = 0;
      if (ids.length) {
        const ph = ids.map(() => "?").join(",");
        const ev = db
          .prepare(`SELECT type, payload_json FROM audit_event WHERE visit_id IN (${ph})`)
          .all(...ids) as { type: string; payload_json: string }[];
        for (const e of ev) {
          const p = JSON.parse(e.payload_json) as Record<string, unknown>;
          if (e.type === "ai_fill" || e.type === "rules_fill" || e.type === "scripted_fill")
            aiFilled += Number(p["items"] ?? 0);
          if (e.type === "edit" && p["aiFilled"] === true) edits++;
          if (e.type === "dictation" && p["source"] === "wispr") wispr++;
        }
      }
      return {
        waiting: rows.filter((r) => r.visit.status === "waiting").length,
        inConsultation: rows.filter((r) => r.visit.status === "in_consultation").length,
        done: rows.filter((r) => r.visit.status === "done").length,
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
    get(visitId: string): { note: ConsultationNote; version: number; locked: boolean } | null {
      const r = db.prepare("SELECT * FROM note WHERE visit_id = ?").get(visitId) as
        { data_json: string; version: number; locked: number } | undefined;
      if (!r) return null;
      return {
        note: ConsultationNote.parse(JSON.parse(r.data_json)),
        version: r.version,
        locked: r.locked === 1,
      };
    },
    put(
      visitId: string,
      note: ConsultationNote,
      version: number,
    ): { ok: true; version: number } | { ok: false; reason: "conflict" | "locked" | "missing" } {
      const cur = notes.get(visitId);
      if (!cur) return { ok: false, reason: "missing" };
      if (cur.locked) return { ok: false, reason: "locked" };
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
  };

  const segments = {
    add(visitId: string, s: SegmentInput): void {
      db.prepare(
        "INSERT INTO transcript_segment (id, visit_id, stage, speaker, lang, text, source, confidence, at) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(randomUUID(), visitId, s.stage, s.speaker, s.lang, s.text, s.source, s.confidence, s.at);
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
    list(date: string): {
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
            `SELECT t.* FROM nursing_task t JOIN visit v ON v.id = t.visit_id WHERE v.visit_date = ? ORDER BY t.created_at DESC`,
          )
          .all(date) as {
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
