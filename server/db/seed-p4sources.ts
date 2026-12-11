import type { Db } from "./connection.ts";
import { istDay } from "../../shared/time/days.ts";
import { MEENAKSHI } from "../../shared/demo/meenakshi.ts";
import { ABHA_DOCS, abhaItemId, MEENAKSHI_DEMO_ITEMS } from "../../shared/record/demo-files.ts";
import { addDemoItem, createItems, dataRootOf, sweepFiles, type PaperPatient } from "../record/items.ts";
import { linkAbha } from "../record/abha-demo.ts";

/** Her demo ABHA link: only the last 4 digits exist anywhere, as for a real one. */
export const MEENAKSHI_ABHA_MASKED = "xx-xxxx-xxxx-4821";

/**
 * CH-11 (record sources: uploads, recordings, ABHA (demo)): this feature's demo data. Owned by CH-11.
 *
 * `server/db/seed.ts` calls it after `seedPlatform` (hospitals, doctors, Meenakshi and Karthik, from
 * `shared/demo/meenakshi.ts`), on an empty database, at a demo reset, and once on a database that lacks
 * the platform seed. Rules: delete this feature's own rows first, so a second call changes nothing; touch
 * only this feature's tables; fictional data only, marked demo. Its tables' foreign keys to core tables
 * cascade (CH-09 design, "Demo data").
 *
 * Meenakshi gets her knee X-ray report (just after the September visit that ordered it), an old 2025
 * prescription (diclofenac 50 mg BD) and her ABHA (demo) link with its two records (a 2019 cataract
 * discharge summary, a 2024 renal report). All are pre-read demo files (`extract_mode` demo), each with a
 * text-on-paper SVG under DATA_DIR. Then files no item points to are swept (her uploads after a reset).
 */
export function seed(db: Db): void {
  const pid = MEENAKSHI.patientId;
  const ids = [...MEENAKSHI_DEMO_ITEMS.map((x) => x.id), ...ABHA_DOCS.map((k) => abhaItemId(k, pid))];
  db.prepare(`DELETE FROM record_item WHERE patient_id = ? AND id IN (${ids.map(() => "?").join(", ")})`).run(
    pid,
    ...ids,
  );
  db.prepare("DELETE FROM abha_link WHERE patient_id = ?").run(pid);
  const root = dataRootOf(db);
  const patient = db.prepare("SELECT name, age_years AS ageYears, sex FROM patient WHERE id = ?").get(pid) as
    PaperPatient | undefined;
  if (patient) {
    const items = createItems(db);
    const today = istDay();
    for (const { id, key } of MEENAKSHI_DEMO_ITEMS)
      addDemoItem(items, root, { id, key, patientId: pid, patient, createdBy: null, today });
    linkAbha(db, root, {
      patientId: pid,
      patient,
      masked: MEENAKSHI_ABHA_MASKED,
      linkedBy: MEENAKSHI.accountId,
      today,
    });
  }
  sweepFiles(db, root);
}
