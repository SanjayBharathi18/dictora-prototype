import type { Db } from "./connection.ts";
import { createRepos } from "./repos.ts";
import { addDoneVisit, daysAgo, freeToken, type SeedDeps } from "./seed-helpers.ts";
import { OTHER_HOSPITAL_FIRST_TOKEN } from "../platform/hospitals.ts";
import { refreshFlags } from "../../shared/clinical/stage-patch.ts";
import { ConsultationNote } from "../../shared/schemas/note.ts";
import type { Visit } from "../../shared/schemas/api.ts";
import { plannedProcedures } from "../../shared/record/procedures.ts";
import { BANYAN_TREE, MEENAKSHI, VIKRAM } from "../../shared/demo/meenakshi.ts";
import {
  DISCHARGE_VISIT,
  PLAN_DAYS_AGO,
  PLANNING_VISIT,
  TIME_SKIP_LABEL,
  TimeSkipEvent,
  type AfterSurgeryResult,
  type AfterSurgeryStatus,
  type JourneyVisit,
  type JourneyVisitKind,
  type JourneyVisitStatus,
} from "../../shared/demo/knee-journey.ts";

/**
 * The knee journey (CH-16). Its start state is the other seeds' work: her three GP visits (CH-09), the
 * X-ray report, old prescription and ABHA records (CH-11), home pincode 560011 (CH-14), no cover (CH-13),
 * the P5 notice unanswered (CH-15), and nothing at Banyan Tree. This seed runs last and removes only the
 * visits the "After surgery" step adds, so a re-run gives the start state again.
 */
export function seed(db: Db): void {
  const repos = createRepos(db);
  for (const id of [PLANNING_VISIT.id, DISCHARGE_VISIT.id])
    if (repos.visits.get(id)) repos.visits.deleteVisit(id);
}

const AUDIT_TYPE = "demo_time_skip";
const ACTOR = "demo";
const DAY_MS = 86_400_000;

/** Her confirmed visits at Banyan Tree, newest first. */
const banyanVisits = (d: SeedDeps): Visit[] =>
  d.repos.visits.confirmedFor(MEENAKSHI.patientId).filter((v) => v.hospitalId === BANYAN_TREE.id);

const plansKnee = (d: SeedDeps, v: Visit): boolean => {
  const note = d.repos.notes.tryGet(v.id)?.note;
  return Boolean(note && plannedProcedures(note).some((p) => p.id === "tkr"));
};

/** The demo cast the step writes for; any missing means the demo data must be reset first. */
function castPresent(d: SeedDeps): boolean {
  const has = (sql: string, id: string) => Boolean(d.db.prepare(sql).get(id));
  return (
    Boolean(d.repos.patients.get(MEENAKSHI.patientId)) &&
    has("SELECT 1 FROM hospital WHERE id = ?", BANYAN_TREE.id) &&
    has("SELECT 1 FROM doctor WHERE id = ?", VIKRAM.id)
  );
}

/**
 * A visit made after the planning date goes back to it, whole days at a time, so the record reads in order
 * (the live consult of beat 4, made "today"). Its own audit events stay as they happened.
 */
function moveVisit(d: SeedDeps, v: Visit, to: string, kind: JourneyVisitKind): void {
  const shift =
    Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${v.visitDate}T00:00:00Z`)) / DAY_MS) * DAY_MS;
  const at = (iso: string | null) => (iso ? new Date(Date.parse(iso) + shift).toISOString() : null);
  const consent = v.consent ? { ...v.consent, at: at(v.consent.at) } : null;
  d.db
    .prepare(
      `UPDATE visit SET visit_date = ?, token_no = ?, arrived_at = ?, started_at = ?, confirmed_at = ?,
         consent_json = ? WHERE id = ?`,
    )
    .run(
      to,
      freeToken(d.repos, to, OTHER_HOSPITAL_FIRST_TOKEN),
      at(v.arrivedAt),
      at(v.startedAt),
      at(v.confirmedAt),
      consent ? JSON.stringify(consent) : null,
      v.id,
    );
  const segments = d.db.prepare("SELECT id, at FROM transcript_segment WHERE visit_id = ?").all(v.id) as {
    id: string;
    at: string;
  }[];
  const setAt = d.db.prepare("UPDATE transcript_segment SET at = ? WHERE id = ?");
  for (const s of segments) setAt.run(at(s.at), s.id);
  const event: TimeSkipEvent = { label: TIME_SKIP_LABEL, kind, made: "moved", from: v.visitDate };
  d.repos.audit.add(v.id, AUDIT_TYPE, event, ACTOR);
}

/** A confirmed visit by Dr Vikram at Banyan Tree, with its Tamil–English transcript. */
function addVisit(d: SeedDeps, j: JourneyVisit): void {
  const date = daysAgo(j.daysAgo);
  const allergies = d.repos.patients.get(MEENAKSHI.patientId)?.allergies ?? [];
  // The schema checks the note; the flags are worked out as the consult page would.
  const note = refreshFlags(ConsultationNote.parse(j.note), { allergies });
  const { startedAt } = addDoneVisit(
    d.repos,
    MEENAKSHI.patientId,
    date,
    freeToken(d.repos, date, OTHER_HOSPITAL_FIRST_TOKEN),
    j.durationSec,
    note,
    { id: j.id, hospitalId: BANYAN_TREE.id, doctorId: VIKRAM.id, consent: j.consent },
  );
  d.repos.segments.addMany(
    j.id,
    j.transcript.map((l) => ({
      stage: l.stage,
      speaker: l.speaker,
      lang: l.lang,
      text: l.text,
      english: l.english,
      source: "scripted" as const,
      confidence: null,
      at: new Date(Date.parse(startedAt) + l.atSec * 1000).toISOString(),
    })),
  );
  const event: TimeSkipEvent = { label: TIME_SKIP_LABEL, kind: j.kind, made: "added", from: null };
  d.repos.audit.add(j.id, AUDIT_TYPE, event, ACTOR);
}

/** What the step has done so far, from its audit events: oldest visit first. */
export function journeyStatus(d: SeedDeps): AfterSurgeryStatus {
  const rows = d.db
    .prepare(
      `SELECT v.id, v.visit_date, v.token_no, a.payload_json FROM audit_event a JOIN visit v ON v.id = a.visit_id
       WHERE a.type = ? AND v.patient_id = ? ORDER BY v.visit_date, v.confirmed_at, a.at`,
    )
    .all(AUDIT_TYPE, MEENAKSHI.patientId) as {
    id: string;
    visit_date: string;
    token_no: number;
    payload_json: string;
  }[];
  const visits: JourneyVisitStatus[] = [];
  for (const r of rows) {
    const event = TimeSkipEvent.safeParse(JSON.parse(r.payload_json));
    if (!event.success || visits.some((v) => v.visitId === r.id)) continue;
    const { kind, made, from } = event.data;
    visits.push({ kind, made, from, visitId: r.id, date: r.visit_date, tokenNo: r.token_no });
  }
  return { done: Boolean(d.repos.visits.get(DISCHARGE_VISIT.id)), label: TIME_SKIP_LABEL, visits };
}

/**
 * The "After surgery" demo step (CH-16.R2), in one transaction: her Banyan Tree visits made after the
 * planning date move back to it; Dr Vikram's planning visit is added when none of them plans a TKR; the
 * discharge visit is added 7 days ago. Once the discharge visit exists, nothing changes. Null when the demo
 * cast is missing (reset first).
 */
export function afterSurgery(d: SeedDeps): AfterSurgeryResult | null {
  return d.db.transaction((): AfterSurgeryResult | null => {
    if (!castPresent(d)) return null;
    if (d.repos.visits.get(DISCHARGE_VISIT.id)) return { ...journeyStatus(d), changed: false };
    const planDate = daysAgo(PLAN_DAYS_AGO);
    for (const v of banyanVisits(d)
      .filter((x) => x.visitDate > planDate)
      .reverse())
      moveVisit(d, v, planDate, plansKnee(d, v) ? "planning" : "consult");
    if (!banyanVisits(d).some((v) => plansKnee(d, v))) addVisit(d, PLANNING_VISIT);
    addVisit(d, DISCHARGE_VISIT);
    return { ...journeyStatus(d), changed: true };
  })();
}
