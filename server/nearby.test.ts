import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadConfig } from "./config.ts";
import { openDb, type Db } from "./db/connection.ts";
import { createRepos, nowIso } from "./db/repos.ts";
import { resetDemo, seedFeatures, seedIfEmpty } from "./db/seed.ts";
import { DEMO_PINCODE, HOSPITAL_PHARMACY_ID, readReference } from "./nearby/reference.ts";
import { MEENAKSHI, MEENAKSHI_VISITS } from "../shared/demo/meenakshi.ts";
import { haversineKm } from "../shared/nearby/geo.ts";
import { itemKey, resolveKey, type RxLike } from "../shared/nearby/item-key.ts";
import { rankPharmacies, type RankPlace } from "../shared/nearby/rank.ts";
import { phoneLinks } from "../shared/nearby/contact.ts";

/** CH-14: P1's reference data, demo stock and seed; then its API. */
function setup() {
  const cfg = loadConfig({ DATA_DIR: ":memory:", DEMO_MODE: "on" } as NodeJS.ProcessEnv);
  const db = openDb(":memory:");
  const repos = createRepos(db);
  seedIfEmpty({ cfg, db, repos });
  return { cfg, db, repos };
}

type Row = Record<string, unknown>;

/** Every row P1 owns, without the times. */
function snapshot(db: Db): string {
  const all = (sql: string) => db.prepare(sql).all() as Row[];
  return JSON.stringify([
    all("SELECT * FROM pincode ORDER BY pincode"),
    all("SELECT * FROM pharmacy ORDER BY id"),
    all("SELECT * FROM medicine_price ORDER BY id"),
    all("SELECT pharmacy_id, item_key, in_stock, demo FROM pharmacy_stock ORDER BY pharmacy_id, item_key"),
    all("SELECT patient_id, pincode, method, set_by FROM patient_home ORDER BY patient_id"),
  ]);
}

const count = (db: Db, sql: string) => (db.prepare(sql).get() as { n: number }).n;

test("CH-14.R2.1: the seed loads the research files, Banyan Tree's pharmacy and her home", () => {
  const { db } = setup();
  const ref = readReference();
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM pincode"), ref.pincodes.length);
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM medicine_price"), ref.prices.length);
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM pharmacy WHERE demo = 0"), ref.places.length);
  assert.deepEqual([ref.places.length, ref.prices.length, ref.pincodes.length], [40, 23, 15]);
  const keys = new Set(ref.prices.map((p) => p.itemKey));
  assert.equal(keys.size, 8);
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM pharmacy_stock"), (ref.places.length + 1) * keys.size);
  // The price list keeps the file's order (the first brand of a product is its typical price).
  const firstBrand = db
    .prepare(
      "SELECT brand FROM medicine_price WHERE item_key = ? AND price_type = 'brand_mrp' ORDER BY id LIMIT 1",
    )
    .get("amlodipine|5 mg|tablet") as { brand: string };
  assert.equal(firstBrand.brand, "Amlokind");
  const h = db.prepare("SELECT * FROM pharmacy WHERE id = ?").get(HOSPITAL_PHARMACY_ID) as Row;
  assert.deepEqual(
    [h.name, h.kind, h.hospital_id, h.phone, h.demo],
    ["Banyan Tree Orthopaedic Hospital Pharmacy", "hospital", "h-banyan", null, 1],
  );
  const home = db
    .prepare("SELECT pincode, method FROM patient_home WHERE patient_id = ?")
    .get(MEENAKSHI.patientId);
  assert.deepEqual({ ...(home as object) }, { pincode: DEMO_PINCODE, method: "seed" });
  // Sources and links survive the load.
  const osm = db
    .prepare("SELECT source, source_ref FROM pharmacy WHERE id LIKE 'osm-%' LIMIT 1")
    .get() as Row;
  assert.equal(osm.source, "OpenStreetMap");
  assert.match(String(osm.source_ref), /^https:\/\/www\.openstreetmap\.org\//);
});

test("CH-14.R2.1: the seed runs twice, and after a demo reset, without a change", () => {
  const s = setup();
  const before = snapshot(s.db);
  seedFeatures(s.db);
  assert.equal(snapshot(s.db), before);
  resetDemo(s);
  assert.equal(snapshot(s.db), before);
});

test("CH-14.R2.1: a home someone else set stays when the seed runs again", () => {
  const { db } = setup();
  const other = db.prepare("SELECT id FROM patient WHERE id <> ? LIMIT 1").get(MEENAKSHI.patientId) as {
    id: string;
  };
  db.prepare(
    "INSERT INTO patient_home (patient_id, pincode, method, set_by, updated_at) VALUES (?, '560041', 'typed', NULL, ?)",
  ).run(other.id, nowIso());
  seedFeatures(db);
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM patient_home"), 2);
});

test("CH-14.R2.4: no Jan Aushadhi owner names or mobile numbers in the data", () => {
  const raw = readFileSync(new URL("./nearby/data/pharmacies.json", import.meta.url), "utf8");
  const rows = JSON.parse(raw) as Row[];
  const fields = [
    "address",
    "id",
    "kind",
    "lat",
    "lng",
    "name",
    "openingHours",
    "phone",
    "pincode",
    "source",
    "sourceRef",
    "storeCode",
  ];
  for (const r of rows) assert.deepEqual(Object.keys(r).sort(), fields, String(r.id));
  const kendras = rows.filter((r) => r.kind === "jan_aushadhi");
  assert.equal(kendras.length, 5);
  for (const k of kendras) {
    assert.equal(k.phone, null);
    assert.match(String(k.name), /^Pradhan Mantri Bhartiya Janaushadhi Kendra PMBJK\d+$/);
    assert.doesNotMatch(JSON.stringify(k), /[6-9]\d{9}|owner|contact|mobile|proprietor/i);
  }
  assert.doesNotMatch(raw, /"(owner|contactPerson|contact_person|mobile|mobileNo|proprietor)"/i);
});

// --- The two cases the journey needs near her home (CH-14.R2.3)

type DbPlace = RankPlace & { phone: string | null; demo: number };

/** Ranks her rows from a pincode's centre with the seeded stock, as the service does. */
function rankAt(db: Db, pincode: string, rows: (RxLike & { id: string })[]) {
  const { prices } = readReference();
  const priced = [...new Set(prices.map((p) => p.itemKey))];
  const home = db.prepare("SELECT lat, lng FROM pincode WHERE pincode = ?").get(pincode) as {
    lat: number;
    lng: number;
  };
  const places = (
    db.prepare("SELECT id, name, kind, lat, lng, phone, demo FROM pharmacy").all() as Row[]
  ).map(
    (p) =>
      ({
        id: p.id,
        name: p.name,
        kind: p.kind,
        phone: p.phone,
        demo: p.demo,
        distanceKm: haversineKm(home, { lat: p.lat as number, lng: p.lng as number }),
      }) as DbPlace,
  );
  const stock = new Set(
    (db.prepare("SELECT pharmacy_id, item_key FROM pharmacy_stock WHERE in_stock = 1").all() as Row[]).map(
      (r) => `${r.pharmacy_id}\u0000${r.item_key}`,
    ),
  );
  const items = rows.map((r) => {
    const k = itemKey(r);
    return { id: r.id, key: k.key, brand: k.brand, priced: resolveKey(k, priced) };
  });
  const ranked = rankPharmacies(places, items, {
    inStock: (p, k) => stock.has(`${p}\u0000${k}`),
    prices,
  });
  const nearest = places
    .filter((p) => p.kind !== "jan_aushadhi")
    .sort((a, b) => a.distanceKm - b.distanceKm)[0]!;
  return { ranked, items, nearest };
}

const rx = (id: string, generic: string, strength: string | null): RxLike & { id: string } => ({
  id,
  drugSpoken: generic,
  generic,
  brand: null,
  strength,
  form: "tablet",
});

/** The discharge prescription after her right knee replacement (briefs/contracts.md; CH-16 seeds it). */
const DISCHARGE = [
  rx("d1", "Apixaban", "2.5 mg"),
  rx("d2", "Paracetamol", "650 mg"),
  rx("d3", "Pantoprazole", "40 mg"),
  rx("d4", "Calcium + Vitamin D3", null),
  rx("d5", "Tramadol", "50 mg"),
  rx("d6", "Amlodipine", "5 mg"),
  rx("d7", "Metformin", "500 mg"),
];
const GP = MEENAKSHI_VISITS.find((v) => v.id === "v-meenakshi-3")!.note.plan.rx;

for (const [name, rows] of [
  ["discharge", DISCHARGE],
  ["GP", GP],
] as const) {
  test(`CH-14.R2.3: near 560011, her ${name} list: one place within 2 km has all; the nearest misses one`, () => {
    const { db } = setup();
    const { ranked, items, nearest } = rankAt(db, DEMO_PINCODE, rows as (RxLike & { id: string })[]);
    assert.ok(
      items.every((i) => i.priced),
      "every item has a price",
    );
    const top = ranked[0]!;
    assert.equal(top.complete, true);
    assert.ok(top.place.distanceKm <= 2, `${top.place.name} at ${top.place.distanceKm} km`);
    assert.ok(phoneLinks((top.place as DbPlace).phone).length > 0, "the top place can be called");
    assert.equal(top.place.name, "Shriniwas Medicals");

    assert.equal(nearest.id, HOSPITAL_PHARMACY_ID, "the nearest is Banyan Tree's own pharmacy");
    const n = ranked.find((r) => r.place.id === nearest.id)!;
    assert.equal(n.has, items.length - 1);
    const amlodipine = items.find((i) => i.key === "amlodipine|5 mg|tablet")!;
    assert.deepEqual(
      n.missing.map((m) => m.itemId),
      [amlodipine.id],
    );
    assert.ok(n.missing[0]!.nearest, "the missing item names a place that has it");
    // The nearest place is the first of those with all but one.
    const partial = ranked.filter((r) => !r.complete);
    assert.equal(partial[0]!.place.id, nearest.id);
  });
}

test("CH-14.R4.3: no Kendra has her whole discharge list (calcium is written without a strength)", () => {
  const { db } = setup();
  const { ranked, items } = rankAt(db, DEMO_PINCODE, DISCHARGE);
  const cal = items.find((i) => i.id === "d4")!;
  assert.deepEqual(cal.priced, {
    key: "calcium carbonate + vitamin d3|500 mg + 250 IU|tablet",
    exact: false,
  });
  for (const r of ranked.filter((x) => x.place.kind === "jan_aushadhi")) {
    assert.equal(r.complete, false);
    assert.equal(r.items.find((i) => i.itemId === "d4")!.reason, "exact");
  }
});
