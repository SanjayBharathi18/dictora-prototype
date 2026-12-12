import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Db } from "./db/connection.ts";
import { nowIso } from "./db/repos.ts";
import { resetDemo, seedFeatures } from "./db/seed.ts";
import { addDoneVisit, daysAgo, freeToken } from "./db/seed-helpers.ts";
import { createNearby, SOURCE_KEYS } from "./nearby/pharmacies.ts";
import { DEMO_PINCODE, DEMO_SOURCE, HOSPITAL_PHARMACY_ID, readReference } from "./nearby/reference.ts";
import { BANYAN_TREE, KARTHIK, MEENAKSHI, MEENAKSHI_VISITS, VIKRAM } from "../shared/demo/meenakshi.ts";
import { rxInstructionLine } from "../shared/i18n/instructions.ts";
import { t } from "../shared/i18n/t.ts";
import { LANGUAGES } from "../shared/i18n/languages.ts";
import { haversineKm } from "../shared/nearby/geo.ts";
import { itemKey, resolveKey, type RxLike } from "../shared/nearby/item-key.ts";
import { rankPharmacies, type RankPlace } from "../shared/nearby/rank.ts";
import { phoneLinks } from "../shared/nearby/contact.ts";
import type { LangCode } from "../shared/schemas/api.ts";
import { NearbyResponse } from "../shared/schemas/nearby.ts";
import { emptyNote, type RxItem } from "../shared/schemas/note.ts";
import { count, logged, setup, signIn } from "./test/kit.ts";

/** CH-14: P1's reference data, demo stock and seed; then its API. */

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

// --- The API (CH-14.R1, R3–R6, R8)

const AMMA = `/api/me/patients/${MEENAKSHI.patientId}`;

test("CH-14.R8.1: every P1 route needs a session, then access to her profile", async () => {
  const s = setup();
  const anon = s.browser();
  for (const [method, path, body] of [
    ["GET", `${AMMA}/home`],
    ["PUT", `${AMMA}/home`, { pincode: "560041", method: "typed" }],
    ["GET", `${AMMA}/nearby`],
  ] as const)
    assert.equal((await anon.call(method, path, body)).status, 401, `${method} ${path}`);
  // Karthik is her family, not a Round 2 patient's.
  const karthik = s.browser();
  await signIn(karthik, KARTHIK.phone);
  const other = s.db.prepare("SELECT id FROM patient WHERE id <> ? LIMIT 1").get(MEENAKSHI.patientId) as {
    id: string;
  };
  assert.equal((await karthik.call("GET", `/api/me/patients/${other.id}/nearby`)).status, 403);
  assert.equal((await karthik.call("GET", `/api/me/patients/${other.id}/home`)).status, 403);
});

test("CH-14.R1.1: Karthik opens Amma's Nearby: 560011 is there, and her GP prescription is ranked", async () => {
  const s = setup();
  const b = s.browser();
  await signIn(b, KARTHIK.phone);
  const home = await b.call("GET", `${AMMA}/home`);
  assert.equal(home.status, 200);
  assert.deepEqual(
    { ...home.json, updatedAt: null },
    {
      pincode: "560011",
      area: "Jayangar III Block, Madhavan Park",
      known: true,
      method: "seed",
      updatedAt: null,
    },
  );

  const r = await b.call("GET", `${AMMA}/nearby`);
  assert.equal(r.status, 200);
  const res = NearbyResponse.parse(r.json);
  assert.equal(res.status, "ok");
  assert.equal(res.visit?.id, "v-meenakshi-3", "her newest confirmed visit with medicines");
  assert.match(res.visit!.label.text, /^Doctor-confirmed · Dr Ananya Rao · /);
  assert.deepEqual(
    res.visits.map((v) => v.id),
    ["v-meenakshi-3", "v-meenakshi-2", "v-meenakshi-1"],
  );
  assert.deepEqual(
    res.items.map((i) => i.key),
    ["metformin|500 mg|tablet", "amlodipine|5 mg|tablet", "paracetamol|650 mg|tablet"],
  );
  assert.equal(
    res.items[0]!.asPrescribed,
    "Metformin 500 mg tablet · 1 tablet — 1-0-1 (BD), After food, 3 months",
  );
  assert.deepEqual(
    [res.items[0]!.ceiling?.type, res.items[0]!.ceiling?.mrpInr, res.items[0]!.ceiling?.sourceDate],
    ["nppa_ceiling", 2.07, "2026-03-25"],
  );
  assert.equal(res.prescription?.patientName, "Meenakshi Sundaram");
  assert.equal(res.pmjay, null, "the visit is 60 days old");
  assert.deepEqual(res.labels, {
    stock: "Demo stock",
    distance: "Distances are straight-line from the centre of pincode 560011, not by road.",
  });
  assert.equal(res.attribution.length, 4);
  assert.match(res.attribution[0]!, /OpenStreetMap contributors \(ODbL\)/);

  // Every item first, nearest first: Shriniwas Medicals, real name, phone, distance, prices with sources.
  const top = res.pharmacies[0]!;
  assert.deepEqual(
    [top.name, top.kind, top.complete, top.has, top.of, top.distanceKm, top.demo, top.source],
    ["Shriniwas Medicals", "pharmacy", true, 3, 3, 0.5, false, "OpenStreetMap"],
  );
  assert.deepEqual(top.phones, [{ display: "08026632258", tel: "tel:+918026632258" }]);
  assert.match(
    top.directionsUrl,
    /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=12\.\d{6},77\.\d{6}$/,
  );
  const prices = top.items.map((i) => [i.price?.type, i.price?.brand, i.price?.mrpInr]);
  assert.deepEqual(prices, [
    ["representative_mrp", "Glycomet", 19.59],
    ["representative_mrp", "Amlokind", 23.82],
    ["representative_mrp", "Dolo", 32.28],
  ]);
  assert.ok(
    top.items.every((i) => i.price!.source && i.price!.sourceUrl.startsWith("https://") && i.price!.asOf),
  );
  assert.equal(top.totalInr, 75.69);

  // Then the nearest with the most: Banyan Tree's own pharmacy, without amlodipine, and where to get it.
  const firstPartial = res.pharmacies.find((p) => !p.complete)!;
  assert.deepEqual(
    [firstPartial.id, firstPartial.kind, firstPartial.demo, firstPartial.has, firstPartial.phones],
    [HOSPITAL_PHARMACY_ID, "hospital", true, 2, []],
  );
  assert.deepEqual(firstPartial.missing, [
    { itemId: res.items[1]!.id, nearest: { id: top.id, name: "Shriniwas Medicals", distanceKm: 0.5 } },
  ]);
  // Complete places all come before partial ones, each group by distance.
  const order = res.pharmacies.map((p) => [p.complete ? 0 : 1, p.complete ? 0 : -p.has, p.distanceKm]);
  const sorted = [...order].sort((a, c) => a[0]! - c[0]! || a[1]! - c[1]! || a[2]! - c[2]!);
  assert.deepEqual(order, sorted);
  assert.ok(res.pharmacies.every((p) => p.distanceKm <= res.maxKm));
});

test("CH-14.R7.2: labels and the distance note in her language; an unknown language is a 400", async () => {
  const s = setup();
  const b = s.browser();
  await signIn(b, KARTHIK.phone);
  const ta = await b.call("GET", `${AMMA}/nearby?lang=ta-IN`);
  assert.equal(ta.json.labels.stock, "டெமோ இருப்பு");
  assert.match(ta.json.labels.distance, /560011/);
  assert.equal(ta.json.pharmacies[0].name, "Shriniwas Medicals", "names stay as written");
  const bad = await b.call("GET", `${AMMA}/nearby?lang=xx-XX`);
  assert.deepEqual([bad.status, bad.json.error.code], [400, "invalid_query"]);
});

test("BUG-180: how to take each medicine is in her language; the pharmacy's text stays English", async () => {
  const s = setup();
  const b = s.browser();
  await signIn(b, KARTHIK.phone);
  const rows = MEENAKSHI_VISITS.find((v) => v.id === "v-meenakshi-1")!.note.plan.rx;
  const get = async (lang: string) =>
    NearbyResponse.parse((await b.call("GET", `${AMMA}/nearby?visitId=v-meenakshi-1&lang=${lang}`)).json);
  const ta = await get("ta-IN");
  // Her visit view's words (rxInstructionLine), without the name the card already shows above them.
  const said = (lang: LangCode) => rows.map((rx) => rxInstructionLine(rx, lang).replace(/^.*? — /, ""));
  assert.deepEqual(
    ta.items.map((i) => i.howToTake),
    said("ta-IN"),
  );
  for (const i of ta.items) {
    assert.match(i.howToTake, /மாத்திரை/);
    assert.doesNotMatch(i.howToTake, /tablet|food|SOS|\bOD\b|PARACETAMOL|PANTOPRAZOLE/i);
  }
  // The doctor's own note, as written, for its own line.
  assert.deepEqual(
    ta.items.map((i) => i.doctorNote),
    ["Not more than 3 tablets a day", "Before breakfast"],
  );
  // The pharmacy reads the send-ahead text in English, whatever her language.
  assert.equal(
    ta.items[0]!.asPrescribed,
    "Paracetamol 650 mg tablet · 1 tablet — SOS, After food, 15 days (Not more than 3 tablets a day)",
  );
  const en = await get("en-IN");
  assert.deepEqual(
    en.items.map((i) => i.asPrescribed),
    ta.items.map((i) => i.asPrescribed),
  );
  assert.deepEqual(
    en.items.map((i) => i.howToTake),
    said("en-IN"),
  );
});

test("CH-14.R1.4: another prescription by visitId; not hers or unknown is a 404", async () => {
  const s = setup();
  const b = s.browser();
  await signIn(b, KARTHIK.phone);
  const v1 = await b.call("GET", `${AMMA}/nearby?visitId=v-meenakshi-1`);
  assert.equal(v1.status, 200);
  assert.deepEqual(
    v1.json.items.map((i: { key: string }) => i.key),
    ["paracetamol|650 mg|tablet", "pantoprazole|40 mg|tablet"],
  );
  assert.equal((await b.call("GET", `${AMMA}/nearby?visitId=v-nobody`)).status, 404);
  const other = s.db
    .prepare("SELECT id FROM visit WHERE patient_id <> ? LIMIT 1")
    .get(MEENAKSHI.patientId) as {
    id: string;
  };
  assert.equal((await b.call("GET", `${AMMA}/nearby?visitId=${other.id}`)).status, 404);
  assert.equal((await b.call("GET", `${AMMA}/nearby?visitId=`)).status, 400);
});

test("CH-14.R1.2: family sets her home; a bad pincode is a 400; the statuses follow", async () => {
  const s = setup();
  const b = s.browser();
  await signIn(b, KARTHIK.phone);
  const put = await b.call("PUT", `${AMMA}/home`, { pincode: "560041", method: "voice" });
  assert.equal(put.status, 200);
  assert.deepEqual([put.json.pincode, put.json.known, put.json.method], ["560041", true, "voice"]);
  const near = await b.call("GET", `${AMMA}/nearby`);
  assert.equal(near.json.status, "ok");
  assert.match(near.json.labels.distance, /560041/);

  for (const bad of [
    { pincode: "56001", method: "typed" },
    { pincode: "060011", method: "typed" },
    { pincode: "560011", method: "seed" },
    { pincode: 560011, method: "typed" },
  ]) {
    const r = await b.call("PUT", `${AMMA}/home`, bad);
    assert.deepEqual([r.status, r.json.error.code], [400, "invalid_body"], JSON.stringify(bad));
  }

  // Not in P1's table, and a real pincode 17.6 km away (560082's centre is off Kanakapura Road).
  await b.call("PUT", `${AMMA}/home`, { pincode: "110001", method: "typed" });
  const unknown = await b.call("GET", `${AMMA}/nearby`);
  assert.deepEqual(
    [unknown.json.status, unknown.json.home.known, unknown.json.pharmacies],
    ["unknown_pincode", false, []],
  );
  await b.call("PUT", `${AMMA}/home`, { pincode: "560082", method: "typed" });
  const far = await b.call("GET", `${AMMA}/nearby`);
  assert.deepEqual([far.json.status, far.json.pharmacies], ["none_near", []]);
  assert.equal(far.json.items.length, 3, "her prescription still shows");

  s.db.prepare("DELETE FROM patient_home WHERE patient_id = ?").run(MEENAKSHI.patientId);
  const none = await b.call("GET", `${AMMA}/home`);
  assert.deepEqual([none.json.pincode, none.json.known], [null, false]);
  assert.equal((await b.call("GET", `${AMMA}/nearby`)).json.status, "no_home");
});

test("CH-14.R1.1: no confirmed prescription: no_rx", () => {
  const s = setup();
  const p = s.repos.patients.create({
    name: "Asha Devi",
    ageYears: 40,
    sex: "F",
    phone: null,
    abhaNumber: null,
    preferredLanguage: "hi-IN",
    allergies: [],
    chronic: [],
  });
  const res = createNearby(s.deps).nearby(
    {
      patientId: p.id,
      name: "Asha Devi",
      firstName: "Asha",
      ageYears: 40,
      sex: "F",
      language: "hi-IN",
      role: "self",
      relation: null,
    },
    null,
    "hi-IN",
  )!;
  assert.deepEqual([res.status, res.visit, res.items, res.pharmacies], ["no_rx", null, [], []]);
});

test("CH-14.R8.1: her pincode is never logged", async () => {
  const s = setup();
  const b = s.browser();
  await signIn(b, KARTHIK.phone);
  const { lines } = await logged(async () => {
    await b.call("PUT", `${AMMA}/home`, { pincode: "560069", method: "typed" });
    await b.call("GET", `${AMMA}/home`);
    await b.call("GET", `${AMMA}/nearby`);
  });
  assert.ok(lines.length >= 3, "the requests were logged");
  assert.ok(lines.every((l) => !l.includes("560069")));
});

/** A row of the discharge prescription, as CH-16 will seed it (briefs/contracts.md). */
const dischargeRx = (
  id: string,
  generic: string,
  strength: string | null,
  f: Partial<RxItem> = {},
): RxItem => ({
  id,
  sourceText: `${generic} ${strength ?? ""}`.trim(),
  provenance: "doctor",
  flags: [],
  drugSpoken: generic,
  generic,
  brand: null,
  formularyId: null,
  form: "tablet",
  strength,
  dose: "1 tablet",
  frequency: "OD",
  pattern: null,
  timing: null,
  route: "oral",
  durationValue: null,
  durationUnit: null,
  instructions: null,
  readBack: "confirmed",
  overrides: [],
  ...f,
});

test("CH-14.R6.1: three days after her knee replacement, the discharge list and the PM-JAY note", async () => {
  const s = setup();
  const note = emptyNote();
  note.chiefComplaint = "Discharge after right total knee replacement";
  note.diagnosis = [
    {
      id: "dx",
      sourceText: "Status post right TKR",
      provenance: "doctor",
      flags: [],
      text: "Status post right TKR",
      kind: "final",
    },
  ];
  note.plan.rx = [
    dischargeRx("d1", "Apixaban", "2.5 mg", {
      frequency: "BD",
      pattern: "1-0-1",
      durationValue: 14,
      durationUnit: "days",
    }),
    dischargeRx("d2", "Paracetamol", "650 mg", {
      frequency: "TDS",
      pattern: "1-1-1",
      timing: "after_food",
      durationValue: 10,
      durationUnit: "days",
    }),
    dischargeRx("d3", "Pantoprazole", "40 mg", {
      pattern: "1-0-0",
      timing: "before_food",
      durationValue: 14,
      durationUnit: "days",
    }),
    dischargeRx("d4", "Calcium + Vitamin D3", null, {
      pattern: "0-1-0",
      durationValue: 30,
      durationUnit: "days",
    }),
    dischargeRx("d5", "Tramadol", "50 mg", { frequency: "SOS", dose: "1 tablet" }),
    dischargeRx("d6", "Amlodipine", "5 mg", { instructions: "Continue" }),
    dischargeRx("d7", "Metformin", "500 mg", { frequency: "BD", pattern: "1-0-1", instructions: "Continue" }),
  ];
  const date = daysAgo(3);
  addDoneVisit(s.repos, MEENAKSHI.patientId, date, freeToken(s.repos, date, 7), 600, note, {
    id: "v-test-discharge",
    hospitalId: BANYAN_TREE.id,
    doctorId: VIKRAM.id,
  });
  const b = s.browser();
  await signIn(b, KARTHIK.phone);
  const res = NearbyResponse.parse((await b.call("GET", `${AMMA}/nearby`)).json);
  assert.equal(res.visit?.id, "v-test-discharge");
  assert.deepEqual(res.prescription, {
    patientName: "Meenakshi Sundaram",
    doctor: "Dr Vikram Shetty",
    hospital: "Banyan Tree Orthopaedic Hospital",
    date,
  });
  assert.deepEqual(res.pmjay, {
    procedure: "Total knee replacement",
    text: "If your surgery was under PM-JAY, medicines for the first 15 days after discharge are part of the package. Ask the hospital's Arogya Mitra desk.",
    source: "Source: Press Information Bureau (PIB), Government of India",
    url: "https://www.pib.gov.in/PressNoteDetails.aspx?NoteId=153181&ModuleId=3",
  });
  assert.equal(res.items.length, 7);
  const cal = res.items.find((i) => i.id === "d4")!;
  assert.deepEqual(cal.priced, {
    key: "calcium carbonate + vitamin d3|500 mg + 250 IU|tablet",
    exact: false,
  });
  const top = res.pharmacies[0]!;
  assert.deepEqual([top.name, top.complete, top.has], ["Shriniwas Medicals", true, 7]);
  assert.equal(top.items.find((i) => i.itemId === "d4")!.price?.forStrength, "500 mg + 250 IU");
  const banyan = res.pharmacies.find((p) => p.id === HOSPITAL_PHARMACY_ID)!;
  assert.deepEqual([banyan.has, banyan.missing.map((m) => m.itemId)], [6, ["d6"]]);
  // A Kendra never stands in for calcium written without a strength.
  for (const k of res.pharmacies.filter((p) => p.kind === "jan_aushadhi"))
    assert.equal(k.items.find((i) => i.itemId === "d4")!.reason, "exact");
  // The GP visit is too old for the note.
  const gp = NearbyResponse.parse((await b.call("GET", `${AMMA}/nearby?visitId=v-meenakshi-3`)).json);
  assert.equal(gp.pmjay, null);
  // In Tamil, the procedure and the note are hers.
  const ta = (await b.call("GET", `${AMMA}/nearby?lang=ta-IN`)).json;
  assert.equal(ta.pmjay.procedure, "முழங்கால் மூட்டு மாற்று அறுவை சிகிச்சை");
  assert.match(ta.pmjay.text, /PM-JAY/);
});

test("BUG-180: two rows of the same product are one item, each row's words kept", async () => {
  const s = setup();
  const note = emptyNote();
  note.plan.rx = [
    dischargeRx("p1", "Paracetamol", "650 mg", { pattern: "1-0-0", instructions: "With milk" }),
    dischargeRx("p2", "Paracetamol", "650 mg", { pattern: "0-0-1", instructions: "With milk" }),
  ];
  const date = daysAgo(1);
  addDoneVisit(s.repos, MEENAKSHI.patientId, date, freeToken(s.repos, date, 7), 600, note, {
    id: "v-test-twice",
    hospitalId: BANYAN_TREE.id,
    doctorId: VIKRAM.id,
  });
  const b = s.browser();
  await signIn(b, KARTHIK.phone);
  const res = NearbyResponse.parse(
    (await b.call("GET", `${AMMA}/nearby?visitId=v-test-twice&lang=ta-IN`)).json,
  );
  assert.equal(res.items.length, 1);
  const [one] = res.items;
  const words = note.plan.rx.map((rx) => rxInstructionLine(rx, "ta-IN").replace(/^.*? — /, ""));
  assert.equal(one!.howToTake, words.join(" "));
  assert.equal(one!.doctorNote, "With milk", "the same note once");
  assert.equal(one!.asPrescribed.split("; ").length, 2);
});

test("BUG-182: a place she already sent this prescription to says so, until that order is closed", async () => {
  const s = setup();
  const b = s.browser();
  await signIn(b, MEENAKSHI.phone);
  const nearby = async (q = "") => NearbyResponse.parse((await b.call("GET", `${AMMA}/nearby${q}`)).json);
  const first = await nearby();
  assert.ok(first.pharmacies.every((p) => p.order === null));
  const top = first.pharmacies[0]!;
  const send = () =>
    b.call("POST", `${AMMA}/orders`, {
      visitId: first.visit!.id,
      pharmacyId: top.id,
      pharmacyName: top.name,
    });
  const sent = await send();
  assert.equal(sent.status, 201);

  // After a reload: sent there, and only there.
  const after = await nearby();
  assert.deepEqual(after.pharmacies[0]!.order, { id: sent.json.id, status: "new" });
  assert.ok(after.pharmacies.slice(1).every((p) => p.order === null));
  // Her other prescriptions were not sent there.
  assert.ok((await nearby("?visitId=v-meenakshi-1")).pharmacies.every((p) => p.order === null));

  // The pharmacy moves it on: still open, with its status.
  assert.equal(
    (await s.call("POST", `/api/pharmacy/orders/${sent.json.id}`, { status: "accepted" })).status,
    200,
  );
  assert.deepEqual((await nearby()).pharmacies[0]!.order, { id: sent.json.id, status: "accepted" });
  // Closed (declined): she may send it again, which is a new order.
  assert.equal(
    (await s.call("POST", `/api/pharmacy/orders/${sent.json.id}`, { status: "declined" })).status,
    200,
  );
  assert.equal((await nearby()).pharmacies[0]!.order, null);
  const again = await send();
  assert.equal(again.status, 201);
  assert.notEqual(again.json.id, sent.json.id);
  assert.deepEqual((await nearby()).pharmacies[0]!.order, { id: again.json.id, status: "new" });
});

/** Every source a response names: the places', their prices' and the price caps'. */
const sourcesOf = (r: NearbyResponse): string[] => [
  ...new Set([
    ...r.pharmacies.map((p) => p.source),
    ...r.pharmacies.flatMap((p) => p.items.flatMap((i) => (i.price ? [i.price.source] : []))),
    ...r.items.flatMap((i) => (i.ceiling ? [i.ceiling.source] : [])),
  ]),
];

test("BUG-185: the places' and prices' sources in her language; in English, as the research files write them", async () => {
  const s = setup();
  const b = s.browser();
  await signIn(b, KARTHIK.phone);
  const get = async (lang: LangCode) =>
    NearbyResponse.parse((await b.call("GET", `${AMMA}/nearby?lang=${lang}`)).json);
  const ref = readReference();
  const written = new Set([
    ...ref.places.map((p) => p.source),
    ...ref.prices.map((p) => p.source),
    DEMO_SOURCE,
  ]);
  const en = sourcesOf(await get("en-IN"));
  assert.ok(en.length >= 5, en.join(" | "));
  for (const src of en) assert.ok(written.has(src), src);

  const ta = await get("ta-IN");
  // Names stay as written (OpenStreetMap, NPPA, PMBI, DPCO 2013, Pharma Sahi Daam…); the words around them are hers.
  const names =
    /OpenStreetMap|NPPA|PMBI|DPCO|IPDMS|Pharma Sahi Daam|Pharmaceuticals & Medical Devices Bureau of India|Dictora|janaushadhi\.gov\.in|MRP/g;
  for (const src of sourcesOf(ta)) assert.doesNotMatch(src.replace(names, ""), /[A-Za-z]{3,}/, src);
  assert.equal(ta.pharmacies.find((p) => p.id === HOSPITAL_PHARMACY_ID)!.source, "Dictora டெமோ (கற்பனையானது)");
  assert.equal(ta.pharmacies[0]!.source, "OpenStreetMap");
});

test("BUG-185: each research source has its name in the 7 languages, the English as written", () => {
  const ref = readReference();
  const sources = new Set([
    ...ref.places.map((p) => p.source),
    ...ref.prices.map((p) => p.source),
    DEMO_SOURCE,
  ]);
  sources.delete("OpenStreetMap"); // a name
  for (const src of sources) {
    const key = SOURCE_KEYS[src];
    assert.ok(key, `${src}: no p1.src key`);
    assert.equal(t(key, "en-IN"), src);
    for (const { code } of LANGUAGES) assert.notEqual(t(key, code), key, `${key} ${code}`);
  }
});
