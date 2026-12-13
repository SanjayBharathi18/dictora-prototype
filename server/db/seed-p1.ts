import type { Db } from "./connection.ts";
import { nowIso } from "./repos.ts";
import { MEENAKSHI } from "../../shared/demo/meenakshi.ts";
import { DEMO_PINCODE, loadReference } from "../nearby/reference.ts";

/**
 * P1 · my medicines nearby: this feature's data.
 *
 * `server/db/seed.ts` calls it after `seedPlatform` (hospitals, doctors, Meenakshi and Karthik, from
 * `shared/demo/meenakshi.ts`), on an empty database, at a demo reset, and once on a database that lacks
 * the platform seed. Rules: delete this feature's own rows first, so a second call changes nothing; touch
 * only this feature's tables; fictional data only, marked demo. Its tables' foreign keys to core tables
 * cascade.
 *
 * It loads P1's reference data (real places and prices with their sources, server/nearby/data/README.md), with
 * Banyan Tree's fictional pharmacy and the demo stock, and sets Meenakshi's home pincode to 560011. Only her
 * row of `patient_home` is replaced: a home someone else set stays.
 */
export function seed(db: Db): void {
  loadReference(db);
  db.prepare("DELETE FROM patient_home WHERE patient_id = ?").run(MEENAKSHI.patientId);
  if (db.prepare("SELECT 1 FROM patient WHERE id = ?").get(MEENAKSHI.patientId))
    db.prepare(
      "INSERT INTO patient_home (patient_id, pincode, method, set_by, updated_at) VALUES (?, ?, 'seed', NULL, ?)",
    ).run(MEENAKSHI.patientId, DEMO_PINCODE, nowIso());
}
