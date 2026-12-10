import type { Db } from "./connection.ts";

/**
 * CH-11 (record sources: uploads, recordings, ABHA (demo)): this feature's demo data. Owned by CH-11;
 * empty until it is built (CH-09 scaffold).
 *
 * `server/db/seed.ts` calls it after `seedPlatform` (hospitals, doctors, Meenakshi and Karthik, from
 * `shared/demo/meenakshi.ts`), on an empty database, at a demo reset, and once on a database that lacks
 * the platform seed. Rules: delete this feature's own rows first, so a second call changes nothing; touch
 * only this feature's tables; fictional data only, marked demo. Its tables' foreign keys to core tables
 * cascade (CH-09 design, "Demo data").
 */
export function seed(db: Db): void {}
