import { readFileSync } from "node:fs";
import { z } from "zod";
import type { Db } from "../db/connection.ts";
import { PmjayPackage } from "../../shared/schemas/cover.ts";

/**
 * The curated PM-JAY packages (CH-13.R1.2). They ship with the code in `pmjay-packages.json` (there is
 * no machine-readable package list, research §6), the seed loads them into `pmjay_package`, and the answers
 * read them from there. A database the seed never reached (DEMO_MODE off, or a volume seeded before CH-13)
 * reads the shipped file instead, so the answer is the same everywhere.
 */
const FILE = new URL("./pmjay-packages.json", import.meta.url);

let shipped: PmjayPackage[] | null = null;

/** The packages in the repo, read once and checked. */
export function shippedPackages(): PmjayPackage[] {
  shipped ??= z.array(PmjayPackage).parse(JSON.parse(readFileSync(FILE, "utf8")));
  return shipped;
}

type PackageRow = {
  id: string;
  procedure_id: string;
  scheme: string;
  state: string;
  rate_inr: number | null;
  tag: string;
  source: string;
  source_url: string;
  as_of: string;
  fact_id: string;
};

/** The packages in the database, else the shipped ones. A row that no longer fits the shape is left out. */
export function packages(db: Db): PmjayPackage[] {
  const rows = db.prepare("SELECT * FROM pmjay_package ORDER BY id").all() as PackageRow[];
  if (!rows.length) return shippedPackages();
  return rows.flatMap((r) => {
    const p = PmjayPackage.safeParse({
      id: r.id,
      procedureId: r.procedure_id,
      scheme: r.scheme,
      state: r.state,
      rateInr: r.rate_inr,
      tag: r.tag,
      source: r.source,
      sourceUrl: r.source_url,
      asOf: r.as_of,
      factId: r.fact_id,
    });
    return p.success ? [p.data] : [];
  });
}

/** Loads the shipped packages into the table, replacing what was there (the seed calls it). */
export function loadPackages(db: Db): void {
  db.prepare("DELETE FROM pmjay_package").run();
  const insert = db.prepare(
    `INSERT INTO pmjay_package (id, procedure_id, scheme, state, rate_inr, tag, source, source_url, as_of, fact_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const p of shippedPackages())
    insert.run(
      p.id,
      p.procedureId,
      p.scheme,
      p.state,
      p.rateInr,
      p.tag,
      p.source,
      p.sourceUrl,
      p.asOf,
      p.factId,
    );
}
