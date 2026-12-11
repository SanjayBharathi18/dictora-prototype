import type { SinceLastVisit } from "../../shared/schemas/ask.ts";
import type { BriefSince } from "../../shared/schemas/record.ts";
import type { RecordView } from "../../shared/record/view.ts";
import { visitSource } from "../../shared/record/open-loops.ts";
import { visitChunkId } from "../../shared/record/chunks.ts";
import type { Deps } from "../http.ts";
import { sinceFeelings, sinceThread } from "../patient/since-thread.ts";
import { t } from "../../shared/i18n/t.ts";

/** At most this many feelings, newest first. */
const MAX_FEELINGS = 10;

/** "How she felt", from a check-in's `feeling_json`: English first, whatever shape CH-12 stores. */
function feelingText(json: string | null): string | null {
  if (!json) return null;
  try {
    const v: unknown = JSON.parse(json);
    if (typeof v === "string") return v.trim() || null;
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      for (const k of ["english", "text", "summary", "note"]) {
        const x = o[k];
        if (typeof x === "string" && x.trim()) return x.trim().slice(0, 300);
      }
    }
  } catch {
    // not JSON: left out
  }
  return null;
}

/** Her daily answer (CH-12 stores better, same or worse) as the doctor reads it: "Felt better". */
function feelingWords(feeling: string): string {
  const key = `p2.feeling.${feeling}`;
  const word = t(key, "en-IN");
  return word === key ? feeling : `Felt ${word.toLowerCase()}`;
}

/**
 * Since last visit (contracts.md, P4.3): her dose check-ins (taken, not taken, unsure) and how she said she
 * felt, from `checkin` rows due at or after `sinceIso` and her daily feelings in the thread (CH-12); her
 * questions and alerts come from CH-12's `sinceThread`. Synchronous; nothing here is logged.
 */
export function sinceLastVisit(d: Deps, patientId: string, sinceIso: string): SinceLastVisit {
  const t = Date.parse(sinceIso);
  const since = Number.isNaN(t) ? sinceIso : new Date(t).toISOString();
  const rows = d.db
    .prepare(
      "SELECT answer, feeling_json, due_at, created_at FROM checkin WHERE patient_id = ? AND due_at >= ? ORDER BY due_at DESC, rowid DESC",
    )
    .all(patientId, since) as {
    answer: string;
    feeling_json: string | null;
    due_at: string;
    created_at: string;
  }[];
  const doses = { taken: 0, notTaken: 0, unsure: 0 };
  const feelings: SinceLastVisit["feelings"] = [];
  for (const r of rows) {
    if (r.answer === "taken") doses.taken++;
    else if (r.answer === "not_taken") doses.notTaken++;
    else if (r.answer === "unsure") doses.unsure++;
    const text = feelingText(r.feeling_json);
    if (text) feelings.push({ at: r.created_at, text });
  }
  for (const f of sinceFeelings(d, patientId, since)) feelings.push({ at: f.at, text: feelingWords(f.text) });
  feelings.sort((a, b) => b.at.localeCompare(a.at));
  return {
    since: sinceIso,
    doses,
    feelings: feelings.slice(0, MAX_FEELINGS),
    ...sinceThread(d, patientId, sinceIso),
  };
}

/**
 * The brief's "since last visit" (R7.2): from her latest visible visit at the viewer's hospital, else her
 * latest visible visit anywhere (a guest has no hospital). Null when she has no visible visit.
 */
export function briefSince(d: Deps, record: RecordView, viewerHospitalId: string | null): BriefSince | null {
  const here = viewerHospitalId ? record.visits.find((v) => v.hospitalId === viewerHospitalId) : undefined;
  const from = here ?? record.visits[0];
  if (!from) return null;
  const sinceIso = from.confirmedAt ?? new Date(`${from.date}T00:00:00+05:30`).toISOString();
  const quote = from.note.chiefComplaint ?? from.note.diagnosis.map((x) => x.text).join("; ");
  return {
    ...sinceLastVisit(d, record.patient.id, sinceIso),
    from: visitSource(from, quote, from.note.chiefComplaint ? visitChunkId(from.id, "cc") : null),
    atViewerHospital: !!here,
  };
}
