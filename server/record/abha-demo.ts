import type { Db } from "../db/connection.ts";
import { nowIso } from "../db/repos.ts";
import { ABHA_DOCS, abhaItemId } from "../../shared/record/demo-files.ts";
import type { AbhaStatus } from "../../shared/schemas/sources.ts";
import { addDemoItem, createItems, type ItemRow, type PaperPatient } from "./items.ts";

/**
 * ABHA (demo) (CH-11.R3, platform.md §6.3). There is no ABDM connection: in demo mode any 14 digits
 * "link" her profile and import two fictional records, once. Everything it adds is labelled
 * "ABHA record (demo)"; only the last 4 digits are kept (never `patient.abha_number`).
 */

type LinkRow = {
  patient_id: string;
  abha_masked: string;
  linked_by: string | null;
  demo: number;
  created_at: string;
};

export function abhaStatus(db: Db, patientId: string, demoMode: boolean): AbhaStatus {
  const link = db.prepare("SELECT * FROM abha_link WHERE patient_id = ?").get(patientId) as
    LinkRow | undefined;
  return {
    available: demoMode,
    linked: Boolean(link),
    abhaMasked: link?.abha_masked ?? null,
    linkedAt: link?.created_at ?? null,
    demo: true,
  };
}

/**
 * Links her profile (demo) and imports the ABHA demo records she doesn't have yet: a second link imports
 * nothing again, and a record she hid stays hidden. Returns how many were added and all of them.
 */
export function linkAbha(
  db: Db,
  root: string,
  o: { patientId: string; patient: PaperPatient; masked: string; linkedBy: string | null; today: string },
): { imported: number; items: ItemRow[] } {
  const items = createItems(db);
  let imported = 0;
  const rows = db.transaction(() => {
    db.prepare(
      `INSERT INTO abha_link (patient_id, abha_masked, linked_by, demo, created_at) VALUES (?, ?, ?, 1, ?)
       ON CONFLICT(patient_id) DO UPDATE SET abha_masked = excluded.abha_masked, linked_by = excluded.linked_by`,
    ).run(o.patientId, o.masked, o.linkedBy, nowIso());
    return ABHA_DOCS.map((key) => {
      const id = abhaItemId(key, o.patientId);
      const have = items.get(o.patientId, id);
      if (have) return have;
      imported++;
      return addDemoItem(items, root, {
        id,
        key,
        patientId: o.patientId,
        patient: o.patient,
        createdBy: o.linkedBy,
        today: o.today,
      });
    });
  })();
  return { imported, items: rows };
}
