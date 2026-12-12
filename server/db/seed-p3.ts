import type { Db } from "./connection.ts";
import { loadPackages } from "../cover/packages.ts";
import { BANYAN_TREE, DEMO_DESKS, GP, MEENAKSHI } from "../../shared/demo/meenakshi.ts";
import type { HospitalPmjay } from "../../shared/schemas/cover.ts";

/**
 * CH-13 (P3 · is it covered here): this feature's demo data. Owned by CH-13.
 *
 * `server/db/seed.ts` calls it after `seedPlatform` (hospitals, doctors, Meenakshi and Karthik, from
 * `shared/demo/meenakshi.ts`), on an empty database, at a demo reset, and once on a database that lacks
 * the platform seed. It deletes its own rows first, so a second call changes nothing:
 *
 *   - the curated packages (TKR ₹65,000 and THR ₹1 lakh [N]), from `server/cover/pmjay-packages.json`;
 *   - each fictional hospital's PM-JAY data (demo data, C9): Banyan Tree is empanelled for orthopaedics and
 *     is not one of the four pilot hospitals; City District Hospital, the government hospital that referred
 *     her, for general medicine. The desk texts are the ones CH-09 seeds (its test checks them), in every
 *     language (`DEMO_DESKS`); the answer adds the "(demo)" label from the hospital's `demo` flag;
 *   - Meenakshi has no card saved, so the demo can capture one.
 */

/** Banyan Tree Orthopaedic Hospital (private): PM-JAY orthopaedics in the demo, not a pilot hospital. */
export const BANYAN_PMJAY: HospitalPmjay = {
  empanelled: ["orthopaedics"],
  pilotNoReferral: false,
  desk: DEMO_DESKS.banyan["en-IN"],
  deskText: DEMO_DESKS.banyan,
};

/** City District Hospital (public, `h-default`): general medicine, where Dr Ananya referred her from. */
export const CITY_DISTRICT_PMJAY: HospitalPmjay = {
  empanelled: ["general_medicine"],
  pilotNoReferral: false,
  desk: DEMO_DESKS.cityDistrict["en-IN"],
  deskText: DEMO_DESKS.cityDistrict,
};

export function seed(db: Db): void {
  loadPackages(db);
  const setPmjay = db.prepare("UPDATE hospital SET pmjay_json = ? WHERE id = ?");
  setPmjay.run(JSON.stringify(BANYAN_PMJAY), BANYAN_TREE.id);
  setPmjay.run(JSON.stringify(CITY_DISTRICT_PMJAY), GP.hospitalId);
  db.prepare("DELETE FROM patient_cover WHERE patient_id = ?").run(MEENAKSHI.patientId);
}
