import { randomUUID } from "node:crypto";
import type { Deps } from "../http.ts";
import type { Repos } from "./repos.ts";
import { istDay } from "../../shared/time/days.ts";
import { emptyNote, type ConsultationNote } from "../../shared/schemas/note.ts";
import type { LangCode } from "../../shared/schemas/api.ts";
import { parsePlan } from "../../shared/parse/plan-router.ts";
import { parseDiagnosis } from "../../shared/parse/diagnosis.ts";
import { parseFindings } from "../../shared/parse/findings.ts";
import { applyPatch, toPatch } from "../../shared/clinical/stage-patch.ts";

/** What a seed needs: the env (for the default hospital and doctor), the database and its repos. */
export type SeedDeps = Pick<Deps, "cfg" | "db" | "repos">;

export function daysAgo(n: number): string {
  return istDay(new Date(Date.now() - n * 86400000));
}

/** A confirmed note from dictated text, through the rule-based parsers (no AI). */
export function buildNote(
  allergies: string[],
  findings: string,
  diagnosis: string,
  plan: string,
  chief: string,
): ConsultationNote {
  const ctx = { allergies };
  let note = emptyNote();
  note.chiefComplaint = chief;
  for (const [stage, raw] of [
    ["findings", parseFindings(findings)],
    ["diagnosis", parseDiagnosis(diagnosis)],
    ["plan", parsePlan(plan)],
  ] as const) {
    note = applyPatch(note, toPatch(stage, raw, "doctor", randomUUID, ctx, note), ctx).note;
  }
  for (const rx of note.plan.rx) rx.readBack = "confirmed";
  return note;
}

/** The first token from `want` up that nobody has on that day (tokens are unique per day). */
export function freeToken(repos: Repos, date: string, want: number): number {
  let token = want;
  while (repos.visits.byToken(date, token)) token++;
  return token;
}

/**
 * A finished visit: arrived, consented, the note confirmed and locked. `opts` places it (hospital,
 * doctor), fixes its id, and gives the patient's spoken yes in her language (default Hindi "haan").
 */
export function addDoneVisit(
  repos: Repos,
  patientId: string,
  date: string,
  token: number,
  duration: number,
  note: ConsultationNote,
  opts: {
    id?: string;
    hospitalId?: string;
    doctorId?: string | null;
    consent?: { language: LangCode; transcript: string };
  } = {},
): { id: string; startedAt: string } {
  const v = repos.visits.create(patientId, token, date, opts.id, {
    hospitalId: opts.hospitalId,
    doctorId: opts.doctorId,
  });
  // Times on the visit's own day, in order: arrival 5–20 min before the start, then the confirm
  // (BUG-011: every arrival was the seed time, after the start; past visits started today).
  // A past visit starts between 09:30 and 17:22 (BUG-127: token 501 used to start it 66 h later).
  const start =
    date === istDay()
      ? Math.max(
          Date.now() - duration * 1000 - (10 + Math.max(0, 12 - token) * 15) * 60_000,
          Date.parse(`${date}T00:30:00+05:30`), // a seed just after midnight stays on today
        )
      : Date.parse(`${date}T09:30:00+05:30`) + (token % 60) * 8 * 60_000;
  const arrived = new Date(start - (5 + ((token * 7) % 16)) * 60_000).toISOString();
  const started = new Date(start).toISOString();
  repos.db
    .prepare("UPDATE visit SET arrived_at = ?, started_at = ? WHERE id = ?")
    .run(arrived, started, v.id);
  repos.visits.setConsent(v.id, {
    given: true,
    method: "voice",
    language: opts.consent?.language ?? "hi-IN",
    transcript: opts.consent?.transcript ?? "haan",
    at: started,
  });
  repos.notes.forcePut(v.id, note, true);
  repos.visits.confirm(v.id, new Date(Date.parse(started) + duration * 1000).toISOString(), duration);
  repos.audit.add(v.id, "ai_fill", { items: 6, seed: true });
  for (const n of note.plan.nursing) repos.nursing.create(v.id, n.id, n.details);
  return { id: v.id, startedAt: started };
}
