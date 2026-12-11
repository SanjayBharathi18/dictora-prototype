import type { Deps } from "../http.ts";
import { createHospitals } from "../platform/hospitals.ts";
import { sourceLabel } from "../../shared/record/provenance.ts";
import { plannedProcedures } from "../../shared/record/procedures.ts";
import type { LangCode } from "../../shared/schemas/api.ts";
import { RecordItemKind, type SourceKey } from "../../shared/schemas/platform.ts";
import { parseExtract } from "../../shared/schemas/record-extract.ts";
import type { HerRecord, PlannedFor } from "../../shared/similar/features.ts";
import { ageBand } from "../../shared/similar/similarity.ts";

/**
 * Loads what P5 reads of her record (R1): her profile, her confirmed visits (doctor-confirmed notes only)
 * and her record items (with their read-out, when it was read live or shipped with a demo file), newest
 * first, each with its source label in `lang` (C19). A doctor never gets what she hid (decision 3); she gets
 * all of her own record. Medicines are left out later, by `herFeatures`.
 */

export type Audience = "doctor" | "patient";

/** A procedure planned in one of her visible visits, with that visit's hospital. */
export type Planned = PlannedFor & { hospitalId: string };

export type LoadedRecord = {
  record: HerRecord;
  /** Planned procedures, newest visit first; one entry per procedure (its newest mention). */
  planned: Planned[];
};

type ItemRow = {
  kind: string;
  title: string;
  item_date: string | null;
  source: string;
  author: string | null;
  text: string | null;
  extract_json: string | null;
  extract_mode: string | null;
  hidden: number;
};

/** The label a record item carries, by its kind (as on her timeline, `server/platform/record.ts`). */
const ITEM_LABEL: Record<RecordItemKind, SourceKey> = {
  upload: "ai_read_upload",
  recording: "patient_recording",
  abha: "abha_demo",
  guest_note: "guest_note",
};

export function loadRecord(
  d: Deps,
  patientId: string,
  audience: Audience,
  lang: LangCode,
): LoadedRecord | null {
  const patient = d.repos.patients.get(patientId);
  if (!patient) return null;
  const hospitals = createHospitals(d.db);
  const visits = d.repos.visits
    .confirmedFor(patientId)
    .filter((v) => audience === "patient" || !v.hidden)
    .flatMap((v) => {
      const n = d.repos.notes.tryGet(v.id);
      if (!n?.locked) return [];
      const { doctor } = hospitals.forVisit(v);
      const label = sourceLabel("doctor_confirmed", { doctor: doctor?.name, date: v.visitDate }, lang);
      return [{ visit: v, label, note: n.note }];
    });
  const rows = d.db
    .prepare(
      `SELECT kind, title, item_date, source, author, text, extract_json, extract_mode, hidden FROM record_item
       WHERE patient_id = ? ORDER BY COALESCE(item_date, substr(created_at, 1, 10)) DESC, created_at DESC`,
    )
    .all(patientId) as ItemRow[];
  const items = rows
    .filter((r) => audience === "patient" || r.hidden !== 1)
    .flatMap((r) => {
      const kind = RecordItemKind.safeParse(r.kind);
      if (!kind.success) return [];
      const read = r.extract_mode === "live" || r.extract_mode === "demo";
      return [
        {
          label: sourceLabel(
            ITEM_LABEL[kind.data],
            { doctor: r.author, hospital: r.source, date: r.item_date },
            lang,
          ),
          title: r.title,
          extract: read ? parseExtract(r.extract_json) : null,
          text: r.text,
        },
      ];
    });
  const planned: Planned[] = [];
  for (const v of visits)
    for (const p of plannedProcedures(v.note))
      if (!planned.some((x) => x.id === p.id))
        planned.push({ ...p, label: v.label, hospitalId: v.visit.hospitalId });
  return {
    record: {
      ageYears: patient.ageYears,
      sex: patient.sex,
      chronic: patient.chronic,
      visits: visits.map(({ label, note }) => ({ label, note })),
      items,
    },
    planned,
  };
}

/** She is a child: P5 isn't offered (decision 5). */
export const isChild = (ageYears: number | null): boolean => ageBand(ageYears) === "0-17";
