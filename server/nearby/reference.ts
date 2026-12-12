import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { Db } from "../db/connection.ts";
import { nowIso } from "../db/repos.ts";
import { BANYAN_TREE } from "../../shared/demo/meenakshi.ts";
import { phoneLinks } from "../../shared/nearby/contact.ts";
import { demoInStock } from "../../shared/nearby/demo-stock.ts";
import { haversineKm } from "../../shared/nearby/geo.ts";
import { janAushadhiKeys } from "../../shared/nearby/rank.ts";
import { PincodeRow, PlaceRow, PriceRow } from "../../shared/schemas/nearby.ts";

/**
 * P1's reference data (CH-14.R2): the research files in `./data` (README there), checked with zod and loaded into
 * `pincode`, `medicine_price` and `pharmacy`; Banyan Tree's own pharmacy (fictional, demo); and demo stock for every
 * place and priced product, with the two cases the demo journey needs near Meenakshi's home (CH-14.R2.3):
 *
 *   - the nearest place (Banyan Tree's pharmacy, 0.2 km) has every product but amlodipine 5 mg, which is on both her
 *     GP and her discharge lists;
 *   - the next nearest place with a phone, within 2 km (Shriniwas Medicals, 0.5 km), has every product.
 */

const DATA_DIR = fileURLToPath(new URL("./data/", import.meta.url));

export type Reference = { places: PlaceRow[]; prices: PriceRow[]; pincodes: PincodeRow[] };

function readRows<S extends z.ZodType>(file: string, row: S): z.output<S>[] {
  return z.array(row).parse(JSON.parse(readFileSync(DATA_DIR + file, "utf8")));
}

let cache: Reference | null = null;

/** The three research files, checked; read once per process. A bad file fails loudly, at the first use. */
export function readReference(): Reference {
  cache ??= {
    places: readRows("pharmacies.json", PlaceRow),
    prices: readRows("prices.json", PriceRow),
    pincodes: readRows("pincodes.json", PincodeRow),
  };
  return cache;
}

/** Meenakshi's demo home (P1.7): Jayanagar. */
export const DEMO_PINCODE = "560011";
/** The product the nearest place lacks. */
const MISSING_AT_NEAREST = "amlodipine|5 mg|tablet";
/** Within this, a place that has everything is "near" (briefs: "within about 2 km"). */
const FULL_WITHIN_KM = 2;

export const HOSPITAL_PHARMACY_ID = `hospital-pharmacy-${BANYAN_TREE.id}`;
/** The source of Banyan Tree's own pharmacy, which is not in the research files. */
export const DEMO_SOURCE = "Dictora demo (fictional)";

/** True when the tables hold the reference data (an older database may not, until the first use loads it). */
export function hasReference(db: Db): boolean {
  const n = (sql: string) => (db.prepare(sql).get() as { n: number }).n;
  return (
    n("SELECT COUNT(*) AS n FROM pincode") > 0 &&
    n("SELECT COUNT(*) AS n FROM medicine_price") > 0 &&
    n("SELECT COUNT(*) AS n FROM pharmacy WHERE kind <> 'hospital'") > 0
  );
}

type HospitalRow = {
  id: string;
  name: string;
  address: string | null;
  pincode: string | null;
  lat: number | null;
  lng: number | null;
};
type PlaceStockRow = { id: string; kind: string; lat: number; lng: number; phone: string | null };

/** Replaces every reference row and all demo stock, in one transaction. Same files, same rows. */
export function loadReference(db: Db): void {
  const ref = readReference();
  const at = nowIso();
  db.transaction(() => {
    db.exec(
      "DELETE FROM pharmacy_stock; DELETE FROM pharmacy; DELETE FROM medicine_price; DELETE FROM pincode;",
    );

    const pin = db.prepare(
      `INSERT INTO pincode (pincode, lat, lng, area, osm_locality, grp, source, source_ref, area_source_ref, osm_ref, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const p of ref.pincodes)
      pin.run(
        p.pincode,
        p.lat,
        p.lng,
        p.area,
        p.osmLocality,
        p.group,
        p.source,
        p.sourceRef,
        p.areaSourceRef,
        p.osmRef,
        p.note,
      );

    const price = db.prepare(
      `INSERT INTO medicine_price (id, item_key, generic, strength, form, pack, pack_units, mrp_inr, per_unit_inr,
         price_type, brand, manufacturer, product_name, source, source_url, as_of, source_date, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    // The id keeps the file's order: the first brand listed for a product is its representative price.
    ref.prices.forEach((p, i) =>
      price.run(
        i + 1,
        p.itemKey,
        p.generic,
        p.strength,
        p.form,
        p.pack,
        p.packUnits,
        p.mrpInr,
        p.perUnitInr,
        p.priceType,
        p.brand,
        p.manufacturer,
        p.productName,
        p.source,
        p.sourceUrl,
        p.asOf,
        p.sourceDate,
        p.notes,
      ),
    );

    const place = db.prepare(
      `INSERT INTO pharmacy (id, name, kind, lat, lng, address, pincode, phone, opening_hours, source, source_ref,
         store_code, hospital_id, demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const p of ref.places)
      place.run(
        p.id,
        p.name,
        p.kind,
        p.lat,
        p.lng,
        p.address,
        p.pincode,
        p.phone,
        p.openingHours,
        p.source,
        p.sourceRef,
        p.storeCode,
        null,
        0,
      );
    // Banyan Tree's own pharmacy, at the hospital: fictional, no phone, labelled demo (P1.6).
    const h = db
      .prepare("SELECT id, name, address, pincode, lat, lng FROM hospital WHERE id = ?")
      .get(BANYAN_TREE.id) as HospitalRow | undefined;
    if (h && h.lat !== null && h.lng !== null)
      place.run(
        HOSPITAL_PHARMACY_ID,
        `${h.name} Pharmacy`,
        "hospital",
        h.lat,
        h.lng,
        h.address,
        h.pincode,
        null,
        null,
        DEMO_SOURCE,
        null,
        null,
        h.id,
        1,
      );

    writeStock(db, ref, at);
  })();
}

/** Demo stock for every place × priced product: the hash, then the two cases near her home. */
function writeStock(db: Db, ref: Reference, at: string): void {
  const keys = [...new Set(ref.prices.map((p) => p.itemKey))];
  const ja = janAushadhiKeys(ref.prices);
  const places = db.prepare("SELECT id, kind, lat, lng, phone FROM pharmacy").all() as PlaceStockRow[];
  const stock = new Map<string, boolean>();
  const set = (placeId: string, key: string, inStock: boolean) =>
    stock.set(`${placeId}\u0000${key}`, inStock);
  for (const p of places)
    for (const k of keys)
      set(p.id, k, p.kind === "jan_aushadhi" ? ja.has(k) && demoInStock(p.id, k) : demoInStock(p.id, k));

  const home = ref.pincodes.find((p) => p.pincode === DEMO_PINCODE);
  if (home) {
    const shops = places
      .filter((p) => p.kind !== "jan_aushadhi")
      .map((p) => ({ ...p, km: haversineKm(home, p) }))
      .sort((a, b) => a.km - b.km);
    const nearest = shops[0];
    const full = shops.find((p) => p !== nearest && p.km <= FULL_WITHIN_KM && phoneLinks(p.phone).length > 0);
    if (nearest) for (const k of keys) set(nearest.id, k, k !== MISSING_AT_NEAREST);
    if (full) for (const k of keys) set(full.id, k, true);
  }

  const row = db.prepare(
    "INSERT INTO pharmacy_stock (pharmacy_id, item_key, in_stock, demo, updated_at) VALUES (?, ?, ?, 1, ?)",
  );
  for (const [k, inStock] of stock) {
    const [placeId, key] = k.split("\u0000") as [string, string];
    row.run(placeId, key, inStock ? 1 : 0, at);
  }
}
