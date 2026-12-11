import type { Deps } from "../http.ts";
import { createHospitals, visitDoctorId } from "../platform/hospitals.ts";
import { RecordItemKind } from "../../shared/schemas/platform.ts";
import { visitFromNote, type RecordData, type RecordItemLine } from "../../shared/patient/record-lines.ts";

/**
 * Her record for the assistant's rules (CH-12): her confirmed visits at every hospital, newest first, with
 * each visit's doctor and hospital, and her record items. Hidden ones too: they are hers; `visibleTo` keeps
 * them from other hospitals' doctors (C18).
 */
export function loadRecordData(d: Deps, patientId: string): RecordData {
  const hospitals = createHospitals(d.db);
  const visits = d.repos.visits.confirmedFor(patientId).flatMap((v) => {
    const n = d.repos.notes.tryGet(v.id);
    if (!n?.locked) return [];
    const { hospital, doctor } = hospitals.forVisit(v);
    return [
      visitFromNote(
        {
          visitId: v.id,
          date: v.visitDate,
          doctorId: doctor?.id ?? visitDoctorId(v),
          doctor: doctor?.name ?? null,
          hospitalId: v.hospitalId,
          hospital: hospital?.name ?? null,
          hidden: v.hidden,
        },
        n.note,
      ),
    ];
  });
  const rows = d.db
    .prepare(
      `SELECT id, kind, title, item_date, source, author, text, hidden FROM record_item WHERE patient_id = ?
       ORDER BY COALESCE(item_date, substr(created_at, 1, 10)) DESC, rowid DESC`,
    )
    .all(patientId) as {
    id: string;
    kind: string;
    title: string;
    item_date: string | null;
    source: string;
    author: string | null;
    text: string | null;
    hidden: number;
  }[];
  const items: RecordItemLine[] = rows.flatMap((r) => {
    const kind = RecordItemKind.safeParse(r.kind);
    return kind.success
      ? [
          {
            itemId: r.id,
            kind: kind.data,
            title: r.title,
            date: r.item_date,
            source: r.source,
            author: r.author,
            text: r.text ?? "",
            hidden: r.hidden === 1,
          },
        ]
      : [];
  });
  return { visits, items };
}

/** The generic names of every medicine in her record ("is apixaban hers?"). */
export function herMedicines(data: RecordData): string[] {
  return [
    ...new Set(data.visits.flatMap((v) => v.rx.map((rx) => rx.generic ?? rx.drugSpoken).filter(Boolean))),
  ];
}

/** Every doctor of her confirmed visits, newest visit first, once each: who an emergency alert goes to. */
export function herDoctors(
  data: RecordData,
): { doctorId: string; visitId: string; hospitalId: string | null }[] {
  const seen = new Set<string>();
  return data.visits.flatMap((v) => {
    if (!v.doctorId || seen.has(v.doctorId)) return [];
    seen.add(v.doctorId);
    return [{ doctorId: v.doctorId, visitId: v.visitId, hospitalId: v.hospitalId }];
  });
}
