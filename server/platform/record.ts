import { randomUUID } from "node:crypto";
import type { Deps } from "../http.ts";
import { nowIso } from "../db/repos.ts";
import type { CheckinLite, VisitPlan } from "../../shared/patient/reminders.ts";
import { createHospitals } from "./hospitals.ts";
import { patientInstructions, type InstructionsMode } from "../ai/instructions.ts";
import { sourceLabel } from "../../shared/record/provenance.ts";
import { parseExtract } from "../../shared/schemas/record-extract.ts";
import { rxDisplayName } from "../../shared/clinical/readback.ts";
import type { LangCode, Visit } from "../../shared/schemas/api.ts";
import {
  CheckinAnswer,
  RecordItemKind,
  type CheckinInput,
  type PatientVisit,
  type SourceKey,
  type TimelineEntry,
} from "../../shared/schemas/platform.ts";

/**
 * Her record (CH-09.R4): her confirmed visits at every hospital plus her record items, as one
 * timeline, newest first, each with exactly one source label (C19). Hidden entries stay here, marked;
 * they are left out only of what others see (R4.4).
 */
type ItemRow = {
  id: string;
  kind: string;
  title: string;
  item_date: string | null;
  source: string;
  author: string | null;
  text: string | null;
  hidden: number;
  demo: number;
  created_at: string;
  extract_json: string | null;
  extract_mode: string | null;
};

/** A recording carries an AI summary only when the LLM read it into lines (CH-11). */
const summarised = (r: Pick<ItemRow, "extract_json" | "extract_mode">): boolean =>
  r.extract_mode === "live" && (parseExtract(r.extract_json)?.lines.length ?? 0) > 0;

/** Which label a record item carries, by its kind. */
const ITEM_LABEL: Record<RecordItemKind, SourceKey> = {
  upload: "ai_read_upload",
  recording: "patient_recording",
  abha: "abha_demo",
  guest_note: "guest_note",
};

const SUMMARY_MAX = 140;

export function createRecord(d: Deps) {
  const hospitals = createHospitals(d.db);

  const visitEntry = (v: Visit, lang: LangCode): TimelineEntry | null => {
    const n = d.repos.notes.tryGet(v.id);
    if (!n) return null; // one unreadable note is logged and left out (BUG-100)
    const { hospital, doctor } = hospitals.forVisit(v);
    const diagnoses = n.note.diagnosis.map((x) => x.text);
    return {
      type: "visit",
      id: v.id,
      date: v.visitDate,
      title: diagnoses.join("; ") || n.note.chiefComplaint || "",
      hospital: hospital?.name ?? null,
      doctor: doctor?.name ?? null,
      label: sourceLabel("doctor_confirmed", { doctor: doctor?.name, date: v.visitDate }, lang),
      summary: n.note.plan.rx.map((x) => [rxDisplayName(x), x.strength].filter(Boolean).join(" ")).join(", "),
      hidden: v.hidden,
      demo: hospital?.demo ?? true,
      diagnoses,
      rxCount: n.note.plan.rx.length,
      kind: null,
    };
  };

  const itemEntry = (r: ItemRow, lang: LangCode): TimelineEntry | null => {
    const kind = RecordItemKind.safeParse(r.kind);
    if (!kind.success) return null;
    const text = (r.text ?? "").trim();
    return {
      type: "item",
      id: r.id,
      date: r.item_date,
      title: r.title,
      hospital: kind.data === "upload" || kind.data === "recording" ? null : r.source,
      doctor: r.author,
      label: sourceLabel(
        ITEM_LABEL[kind.data],
        {
          doctor: r.author,
          hospital: r.source,
          date: r.item_date,
          ...(kind.data === "recording" ? { summarised: summarised(r) } : {}),
        },
        lang,
      ),
      summary: text.length > SUMMARY_MAX ? `${text.slice(0, SUMMARY_MAX - 1)}…` : text,
      hidden: r.hidden === 1,
      demo: r.demo === 1,
      diagnoses: [],
      rxCount: 0,
      kind: kind.data,
    };
  };

  const record = {
    /** Every entry of her record, newest first; an undated item goes by when it was added. */
    timeline(patientId: string, lang: LangCode): TimelineEntry[] {
      const visits = d.repos.visits.confirmedFor(patientId).flatMap((v) => {
        const e = visitEntry(v, lang);
        return e ? [{ e, at: `${v.visitDate}${v.confirmedAt ?? ""}` }] : [];
      });
      const items = (
        d.db.prepare("SELECT * FROM record_item WHERE patient_id = ?").all(patientId) as ItemRow[]
      ).flatMap((r) => {
        const e = itemEntry(r, lang);
        return e ? [{ e, at: r.item_date ?? r.created_at.slice(0, 10) }] : [];
      });
      return [...visits, ...items].sort((a, b) => b.at.localeCompare(a.at)).map((x) => x.e);
    },
    /** One of her confirmed visits, or null (not hers, not confirmed, or unreadable). */
    confirmedVisit(patientId: string, visitId: string): Visit | null {
      const v = d.repos.visits.get(visitId);
      return v && v.patientId === patientId && v.status === "done" && d.repos.notes.tryGet(v.id)?.locked
        ? v
        : null;
    },
    /** The visit as her doctor confirmed it: plan, transcript, labels (R4.3). */
    visit(patientId: string, visitId: string, lang: LangCode): PatientVisit | null {
      const v = record.confirmedVisit(patientId, visitId);
      const n = v ? d.repos.notes.tryGet(v.id) : null;
      if (!v || !n) return null;
      const { hospital, doctor } = hospitals.forVisit(v);
      return {
        id: v.id,
        patientId,
        date: v.visitDate,
        hospital,
        doctor,
        label: sourceLabel("doctor_confirmed", { doctor: doctor?.name, date: v.visitDate }, lang),
        hidden: v.hidden,
        demo: hospital?.demo ?? true,
        chiefComplaint: n.note.chiefComplaint,
        diagnosis: n.note.diagnosis,
        plan: n.note.plan,
        transcript: d.repos.segments
          .list(v.id)
          .map((s) => ({ speaker: s.speaker, lang: s.lang, text: s.text, english: s.english, at: s.at })),
        transcriptLabel: sourceLabel("transcript", { doctor: doctor?.name, date: v.visitDate }, lang),
      };
    },
    /** Her confirmed visits' plans, for today's doses and follow-ups (R5.1). Hidden ones too: they're hers. */
    plans(patientId: string): VisitPlan[] {
      return d.repos.visits.confirmedFor(patientId).flatMap((v) => {
        const n = d.repos.notes.tryGet(v.id);
        if (!n) return [];
        const { hospital, doctor } = hospitals.forVisit(v);
        return [
          {
            visitId: v.id,
            visitDate: v.visitDate,
            rx: n.note.plan.rx,
            followUp: n.note.plan.followUp,
            doctor: doctor?.name ?? null,
            hospital: hospital?.name ?? null,
          },
        ];
      });
    },
    /** Her check-ins for doses due on one IST day. */
    checkins(patientId: string, day: string): CheckinLite[] {
      const from = new Date(`${day}T00:00:00+05:30`).toISOString();
      const to = new Date(Date.parse(from) + 86_400_000).toISOString();
      return (
        d.db
          .prepare(
            "SELECT visit_id, rx_item_id, due_at, answer, created_at FROM checkin WHERE patient_id = ? AND due_at >= ? AND due_at < ? ORDER BY created_at, rowid",
          )
          .all(patientId, from, to) as {
          visit_id: string | null;
          rx_item_id: string | null;
          due_at: string;
          answer: string;
          created_at: string;
        }[]
      ).flatMap((r) => {
        const answer = CheckinAnswer.safeParse(r.answer);
        return answer.success
          ? [
              {
                visitId: r.visit_id,
                rxItemId: r.rx_item_id,
                dueAt: r.due_at,
                answer: answer.data,
                createdAt: r.created_at,
              },
            ]
          : [];
      });
    },
    /**
     * Stores her answer to "Did you take it?" (R5.3): the medicine, the due time, the answer, voice or
     * tap, and who answered. The due time is kept in UTC so a day's check-ins sort and select by text.
     */
    addCheckin(patientId: string, medicine: string, input: CheckinInput, byAccount: string): string {
      const id = randomUUID();
      d.db
        .prepare(
          `INSERT INTO checkin (id, patient_id, visit_id, rx_item_id, medicine, due_at, answer, method, by_account, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          patientId,
          input.visitId,
          input.rxItemId,
          medicine,
          new Date(input.dueAt).toISOString(),
          input.answer,
          input.method,
          byAccount,
          nowIso(),
        );
      return id;
    },
    /** Hides or shows one of her record items; false when it isn't hers. */
    setItemHidden(patientId: string, itemId: string, hidden: boolean): boolean {
      return (
        d.db
          .prepare("UPDATE record_item SET hidden = ? WHERE id = ? AND patient_id = ?")
          .run(hidden ? 1 : 0, itemId, patientId).changes > 0
      );
    },
  };
  return record;
}

export type PatientRecord = ReturnType<typeof createRecord>;

/**
 * A confirmed visit's instructions in one language, from the confirmed note only (the faithful path,
 * C5), cached in the note. The take-home page and the patient app both use it.
 */
export async function visitInstructions(
  d: Deps,
  visit: Visit,
  language: LangCode,
  signal: AbortSignal,
): Promise<{ text: string; mode: InstructionsMode | "cached" }> {
  const patient = d.repos.patients.get(visit.patientId)!;
  const n = d.repos.notes.get(visit.id)!;
  const cached = n.locked ? n.note.patientInstructions[language] : undefined;
  if (cached) return { text: cached, mode: "cached" };
  const out = await patientInstructions({
    note: n.note,
    patient,
    doctorName: createHospitals(d.db).forVisit(visit).doctor?.name ?? d.cfg.DOCTOR_NAME,
    language,
    llm: d.llm,
    speech: d.speech,
    live: d.cfg.llmMode === "live",
    system: d.prompts.instructions,
    signal,
  });
  if (n.locked) d.repos.notes.cacheInstructions(visit.id, language, out.text);
  return out;
}
