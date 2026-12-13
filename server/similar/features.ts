import type { Deps } from "../http.ts";
import { createHospitals } from "../platform/hospitals.ts";
import { itemLabel } from "../../shared/record/item-label.ts";
import { sourceLabel } from "../../shared/record/provenance.ts";
import { plannedProcedures } from "../../shared/record/procedures.ts";
import type { LangCode } from "../../shared/schemas/api.ts";
import { RecordItemKind } from "../../shared/schemas/platform.ts";
import { parseExtract } from "../../shared/schemas/record-extract.ts";
import type { HerRecord, PlannedFor } from "../../shared/similar/features.ts";
import { ageBand } from "../../shared/similar/similarity.ts";

/**
 * Loads what P5 reads of her record for the doctor's panel: her profile, her confirmed visits
 * (doctor-confirmed notes only) and her record items (with their read-out, when it was read live or shipped
 * with a demo file), newest first, each with its source label in `lang`. The doctor never gets what she
 * hid. Medicines are left out later, by `herFeatures`.
 */

type LoadedRecord = {
  record: HerRecord;
  /** Procedures planned in her visible visits, newest first; one entry each (its newest mention). */
  planned: PlannedFor[];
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

export function loadRecord(d: Deps, patientId: string, lang: LangCode): LoadedRecord | null {
  const patient = d.repos.patients.get(patientId);
  if (!patient) return null;
  const hospitals = createHospitals(d.db);
  const visits = d.repos.visits
    .confirmedFor(patientId)
    .filter((v) => !v.hidden)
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
    .filter((r) => r.hidden !== 1)
    .flatMap((r) => {
      const kind = RecordItemKind.safeParse(r.kind);
      if (!kind.success) return [];
      const read = r.extract_mode === "live" || r.extract_mode === "demo";
      const extract = parseExtract(r.extract_json);
      return [
        {
          label: itemLabel(
            {
              kind: kind.data,
              author: r.author,
              source: r.source,
              date: r.item_date,
              extractMode: r.extract_mode,
              extract,
            },
            lang,
            "doctor",
          ),
          title: r.title,
          extract: read ? extract : null,
          text: r.text,
        },
      ];
    });
  const planned: PlannedFor[] = [];
  for (const v of visits)
    for (const p of plannedProcedures(v.note))
      if (!planned.some((x) => x.id === p.id)) planned.push({ ...p, label: v.label });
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

/** She is a child: she is never compared. */
export const isChild = (ageYears: number | null): boolean => ageBand(ageYears) === "0-17";
