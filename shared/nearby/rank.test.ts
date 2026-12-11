import { test } from "node:test";
import assert from "node:assert/strict";
import type { PriceRow } from "../schemas/nearby.ts";
import {
  canSell,
  ceilingFor,
  janAushadhiKeys,
  priceFor,
  rankPharmacies,
  type RankItem,
  type RankPlace,
} from "./rank.ts";

const price = (o: Partial<PriceRow> & Pick<PriceRow, "itemKey" | "priceType" | "mrpInr">): PriceRow => ({
  generic: o.itemKey.split("|")[0]!,
  strength: o.itemKey.split("|")[1]!,
  form: o.itemKey.split("|")[2]!,
  pack: "10 tablets",
  packUnits: 10,
  perUnitInr: Math.round(o.mrpInr * 10) / 100,
  brand: null,
  manufacturer: null,
  productName: `${o.itemKey} ${o.priceType}`,
  source: `${o.priceType} source`,
  sourceUrl: "https://example.gov.in/x",
  asOf: "2026-12-10",
  sourceDate: null,
  notes: null,
  ...o,
});

const PCM = "paracetamol|650 mg|tablet";
const AML = "amlodipine|5 mg|tablet";
const CAL = "calcium carbonate + vitamin d3|500 mg + 250 IU|tablet";
const PAN = "pantoprazole|40 mg|tablet";

const PRICES: PriceRow[] = [
  price({ itemKey: PCM, priceType: "jan_aushadhi_mrp", mrpInr: 15.47, packUnits: 15 }),
  price({ itemKey: PCM, priceType: "nppa_ceiling", mrpInr: 2.05, packUnits: 1, sourceDate: "2026-03-25" }),
  price({ itemKey: PCM, priceType: "brand_mrp", mrpInr: 32.28, packUnits: 15, brand: "Dolo" }),
  price({ itemKey: AML, priceType: "jan_aushadhi_mrp", mrpInr: 5.68 }),
  price({ itemKey: AML, priceType: "brand_mrp", mrpInr: 23.82, packUnits: 15, brand: "Amlokind" }),
  price({ itemKey: AML, priceType: "brand_mrp", mrpInr: 80.51, packUnits: 30, brand: "Stamlo" }),
  price({ itemKey: CAL, priceType: "jan_aushadhi_mrp", mrpInr: 7.94 }),
  price({ itemKey: CAL, priceType: "brand_mrp", mrpInr: 163.45, packUnits: 15, brand: "Shelcal" }),
  price({ itemKey: PAN, priceType: "brand_mrp", mrpInr: 192.8, packUnits: 15, brand: "Pan" }),
];

const item = (id: string, key: string, o: Partial<RankItem> = {}): RankItem => ({
  id,
  key,
  brand: null,
  priced: { key, exact: true },
  ...o,
});

const place = (id: string, km: number, kind: RankPlace["kind"] = "pharmacy"): RankPlace => ({
  id,
  name: `Place ${id}`,
  kind,
  distanceKm: km,
});

/** Stock as a table: place id → keys it has. */
const stockOf =
  (t: Record<string, string[]>) =>
  (placeId: string, key: string): boolean =>
    t[placeId]?.includes(key) ?? false;

const ITEMS = [item("r1", PCM), item("r2", AML), item("r3", PAN)];

test("CH-14.R3.1: every item first, nearest first; then the most items, then the nearest", () => {
  const places = [
    place("a", 0.3),
    place("b", 0.9),
    place("c", 1.5),
    place("d", 0.5),
    place("e", 0.7),
    place("f", 6.2),
    place("g", 0.2),
  ];
  const inStock = stockOf({
    a: [PCM, AML],
    b: [PCM, AML, PAN],
    c: [PCM, AML, PAN],
    d: [PAN],
    e: [AML, PAN],
    f: [PCM, AML, PAN], // beyond 5 km
    g: [], // has none
  });
  const ranked = rankPharmacies(places, ITEMS, { inStock, prices: PRICES });
  assert.deepEqual(
    ranked.map((r) => r.place.id),
    ["b", "c", "a", "e", "d"],
  );
  assert.deepEqual(
    ranked.map((r) => [r.complete, r.has, r.of]),
    [
      [true, 3, 3],
      [true, 3, 3],
      [false, 2, 3],
      [false, 2, 3],
      [false, 1, 3],
    ],
  );
});

test("CH-14.R3.2: each missing item names the nearest listed place that has it", () => {
  const places = [place("a", 0.3), place("b", 0.94), place("d", 0.5), place("f", 6)];
  const inStock = stockOf({ a: [PCM, AML], b: [PCM, AML, PAN], d: [PAN], f: [PCM, AML, PAN] });
  const ranked = rankPharmacies(places, ITEMS, { inStock, prices: PRICES });
  const a = ranked.find((r) => r.place.id === "a")!;
  assert.deepEqual(a.missing, [{ itemId: "r3", nearest: { id: "d", name: "Place d", distanceKm: 0.5 } }]);
  const d = ranked.find((r) => r.place.id === "d")!;
  assert.deepEqual(d.missing, [
    { itemId: "r1", nearest: { id: "a", name: "Place a", distanceKm: 0.3 } },
    { itemId: "r2", nearest: { id: "a", name: "Place a", distanceKm: 0.3 } },
  ]);
  // Nobody listed has it: null, never the place beyond 5 km.
  const only = rankPharmacies([place("a", 0.3), place("f", 6)], ITEMS, { inStock, prices: PRICES });
  assert.deepEqual(
    only[0]!.missing.find((m) => m.itemId === "r3"),
    { itemId: "r3", nearest: null },
  );
  const b = ranked.find((r) => r.place.id === "b")!;
  assert.equal(b.missing.length, 0);
  assert.ok(b.items.every((i) => i.ok && i.reason === null));
});

test("CH-14.R4.3: a Kendra gives only a generic row written exactly as its product, never a substitute", () => {
  const ja = janAushadhiKeys(PRICES);
  const kendra = place("k", 0.4, "jan_aushadhi");
  const all = () => true;
  assert.deepEqual(canSell(kendra, item("r1", PCM), all, ja), { ok: true, reason: null });
  // The doctor named a brand: the Kendra's generic is not offered in its place.
  assert.deepEqual(canSell(kendra, item("r1", PCM, { brand: "Dolo" }), all, ja), {
    ok: false,
    reason: "exact",
  });
  // No strength written: priced as the only listed strength, but not exact.
  const cal = item("r4", "calcium carbonate + vitamin d3||tablet", { priced: { key: CAL, exact: false } });
  assert.deepEqual(canSell(kendra, cal, all, ja), { ok: false, reason: "exact" });
  // No Jan Aushadhi product, or not in the price list at all.
  assert.deepEqual(canSell(kendra, item("r3", PAN), all, ja), { ok: false, reason: "exact" });
  assert.deepEqual(canSell(kendra, item("r5", "zerodol p|100 mg|tablet", { priced: null }), all, ja), {
    ok: false,
    reason: "exact",
  });
  // An exact generic it does not have in stock.
  assert.deepEqual(
    canSell(kendra, item("r1", PCM), () => false, ja),
    { ok: false, reason: "stock" },
  );
  // Any other place sells brands and unpriced items alike.
  const shop = place("s", 0.4);
  assert.deepEqual(canSell(shop, item("r1", PCM, { brand: "Dolo" }), all, ja), { ok: true, reason: null });
  assert.deepEqual(canSell(shop, cal, all, ja), { ok: true, reason: null });
  assert.deepEqual(canSell(shop, item("r5", "zerodol p|100 mg|tablet", { priced: null }), all, ja).ok, true);
});

test("CH-14.R4.3: the stock of an item is looked up by its priced product", () => {
  const cal = item("r4", "calcium carbonate + vitamin d3||tablet", { priced: { key: CAL, exact: false } });
  const seen: string[] = [];
  canSell(place("s", 1), cal, (_p, k) => (seen.push(k), true), new Set());
  canSell(
    place("s", 1),
    item("r5", "zerodol p|100 mg|tablet", { priced: null }),
    (_p, k) => (seen.push(k), true),
    new Set(),
  );
  assert.deepEqual(seen, [CAL, "zerodol p|100 mg|tablet"]);
});

test("CH-14.R4.2: the named brand's MRP, else the first listed brand's as typical; a Kendra's own MRP", () => {
  const shop = { kind: "pharmacy" as const };
  const dolo = priceFor(shop, item("r1", PCM, { brand: "DOLO" }), PRICES)!;
  assert.deepEqual([dolo.type, dolo.brand, dolo.mrpInr, dolo.packUnits], ["brand_mrp", "Dolo", 32.28, 15]);
  const stamlo = priceFor(shop, item("r2", AML, { brand: "Stamlo" }), PRICES)!;
  assert.deepEqual([stamlo.type, stamlo.brand, stamlo.mrpInr], ["brand_mrp", "Stamlo", 80.51]);
  // A generic row, and a brand that is not listed: the first listed brand, labelled typical.
  const generic = priceFor(shop, item("r2", AML), PRICES)!;
  assert.deepEqual([generic.type, generic.brand, generic.mrpInr], ["representative_mrp", "Amlokind", 23.82]);
  const other = priceFor(shop, item("r2", AML, { brand: "Amlong" }), PRICES)!;
  assert.deepEqual([other.type, other.brand], ["representative_mrp", "Amlokind"]);
  // A hospital's pharmacy is priced like any other.
  assert.deepEqual(priceFor({ kind: "hospital" }, item("r2", AML), PRICES), generic);
  const ja = priceFor({ kind: "jan_aushadhi" }, item("r1", PCM), PRICES)!;
  assert.deepEqual([ja.type, ja.mrpInr, ja.source], ["jan_aushadhi_mrp", 15.47, "jan_aushadhi_mrp source"]);
  // Not exact: the price says which strength it is for.
  const cal = priceFor(
    shop,
    item("r4", "calcium carbonate + vitamin d3||tablet", { priced: { key: CAL, exact: false } }),
    PRICES,
  )!;
  assert.deepEqual([cal.type, cal.forStrength], ["representative_mrp", "500 mg + 250 IU"]);
  assert.equal(dolo.forStrength, null);
  assert.equal(priceFor(shop, item("r5", "zerodol p|100 mg|tablet", { priced: null }), PRICES), null);
  // Every price keeps its source, link and dates.
  assert.deepEqual(
    [dolo.source, dolo.sourceUrl, dolo.asOf, dolo.productName],
    ["brand_mrp source", "https://example.gov.in/x", "2026-12-10", `${PCM} brand_mrp`],
  );
});

test("CH-14.R4.2: NPPA's ceiling is context, when the product is scheduled", () => {
  const c = ceilingFor(item("r1", PCM), PRICES)!;
  assert.deepEqual([c.type, c.mrpInr, c.packUnits, c.sourceDate], ["nppa_ceiling", 2.05, 1, "2026-03-25"]);
  assert.equal(ceilingFor(item("r3", PAN), PRICES), null);
  assert.equal(ceilingFor(item("r5", "x||tablet", { priced: null }), PRICES), null);
});

test("CH-14.R4.4: the total is one pack of each item it can give that has a price", () => {
  const items = [...ITEMS, item("r5", "zerodol p|100 mg|tablet", { priced: null })];
  const inStock = stockOf({
    a: [PCM, AML, PAN, "zerodol p|100 mg|tablet"],
    k: [PCM, AML],
  });
  const ranked = rankPharmacies([place("a", 1), place("k", 2, "jan_aushadhi")], items, {
    inStock,
    prices: PRICES,
  });
  const a = ranked.find((r) => r.place.id === "a")!;
  assert.equal(a.totalInr, 248.9); // 32.28 + 23.82 + 192.80
  assert.equal(a.unpriced, 1);
  const k = ranked.find((r) => r.place.id === "k")!;
  assert.equal(k.totalInr, 21.15); // 15.47 + 5.68
  assert.deepEqual(
    k.items.map((i) => [i.itemId, i.ok, i.reason]),
    [
      ["r1", true, null],
      ["r2", true, null],
      ["r3", false, "exact"],
      ["r5", false, "exact"],
    ],
  );
  assert.equal(k.items[2]!.price, null, "no price for what it cannot give");
  assert.deepEqual(rankPharmacies([place("a", 1)], [], { inStock, prices: PRICES }), []);
});
