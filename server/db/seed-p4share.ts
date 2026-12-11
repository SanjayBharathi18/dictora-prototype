import type { Db } from "./connection.ts";

/**
 * CH-10 (P4 · share and the next-doctor brief): this feature's demo data. Owned by CH-10.
 *
 * There are no demo shares: the demo creates its share live, from her phone. A reset (and a second call)
 * clears every share, its view log and the cached extractions, so the demo starts clean. Touches only this
 * feature's tables; their foreign keys to core tables cascade (CH-09 design, "Demo data").
 */
export function seed(db: Db): void {
  db.exec("DELETE FROM share_view; DELETE FROM share; DELETE FROM visit_extract;");
}
