---
change: CH-14
title: P1 · My medicines nearby — Design
docs-touched: [docs/system.md §2 §3 §4 §7 §8, README.md (licence line)]
---

# CH-14 · P1 · My medicines nearby — Design

## Overview

`GET /api/me/patients/:pid/nearby` takes her prescription (newest confirmed visit with Rx rows, or `?visitId=`)
and her home pincode (`patient_home`), keys each row, and ranks the real places within 5 km of the pincode centre
by demo stock, with real prices. It is deterministic (C7): no outbound call. The view `#/nearby` shows the list,
speaks the top result in her language, and offers Call, Directions and Send ahead.

## Components

| Component | File | Responsibility |
|---|---|---|
| Item keys | `shared/nearby/item-key.ts` | Rx row → `{ key: generic\|strength\|form, generic, strength, form, brand, name }`; `resolveKey()` to a priced product |
| Distance, stock | `shared/nearby/geo.ts`, `demo-stock.ts` | Haversine km; `demoInStock(pharmacyId, key)` = FNV-1a(salt, ids) mod 100 < 75 |
| Ranking, cost | `shared/nearby/rank.ts` | `canSell`, `priceFor`, `ceilingFor`, `rankPharmacies` |
| Actions | `shared/nearby/send-ahead.ts`, `contact.ts` | Prescription text, WhatsApp/SMS links (no number); `tel:` hrefs, directions URL |
| Voice, PM-JAY | `shared/nearby/pincode.ts`, `pmjay-note.ts` | Digits from speech in 7 languages; the 15-day rule |
| Shapes | `shared/schemas/nearby.ts` | `HomeInput`, `Home`, `NearbyResponse` (zod) |
| Data | `server/nearby/data/*.json`, `README.md` | The research files, copied unchanged; licence notes |
| Loader | `server/nearby/reference.ts` | zod-checks the JSON, fills the tables, Banyan Tree's pharmacy, demo stock and its guarantees |
| Service, routes | `server/nearby/pharmacies.ts`, `server/routes/p1-nearby.ts` | `createNearby(d)`; loads the data on first use if empty |
| Schema, seed | `server/db/migrations/p1.ts`, `server/db/seed-p1.ts` | Tables; reference data + Meenakshi's home 560011 |
| Strings, view | `shared/i18n/ui/p1.ts`, `src/me/views/nearby.ts` | `p1.*` in 7 languages; the screen |

## API contract

| Method & path | Body → Response | Errors |
|---|---|---|
| `GET /api/me/patients/:pid/home` | → `Home = { pincode, area, known, method, updatedAt }` (`pincode` null when unset) | 401, 403 |
| `PUT /api/me/patients/:pid/home` | `{ pincode: /^[1-9]\d{5}$/, method: "voice"\|"typed" }` → `Home` (self or family) | 400 `invalid_body` |
| `GET /api/me/patients/:pid/nearby?visitId=&lang=` | → `NearbyResponse` | 404 `not_found`, 400 `invalid_query` |

`NearbyResponse = { status, home, visits[], visit, prescription, items[], pharmacies[], pmjay, labels, attribution,
maxKm }` (zod in `shared/schemas/nearby.ts`, with the research files' row shapes `PriceRow`, `PlaceRow`, `PincodeRow`):
- `status`: `ok` · `no_home` · `unknown_pincode` · `none_near` · `no_rx`.
- `visits[]` `{ id, date, doctor, hospital, rxCount }`; `visit` adds its `label` (C19). `prescription`
  `{ patientName, doctor, hospital, date }` feeds the send-ahead text.
- `items[]` `{ id, key, name, brand, asPrescribed, priced: { key, exact } | null, ceiling: PriceRef | null }`, one
  per stock key (rows with the same key count once; their lines are joined with "; ").
- `pharmacies[]` `{ id, name, kind: pharmacy|jan_aushadhi|hospital, lat, lng, address, phones: { display, tel }[],
  openingHours, distanceKm, complete, has, of, items: { itemId, ok, reason: stock|exact|null, price }[], missing:
  { itemId, nearest: { id, name, distanceKm } | null }[], totalInr, unpriced, source, sourceRef, demo,
  directionsUrl }`.
- `PriceRef = { type: brand_mrp|representative_mrp|jan_aushadhi_mrp|nppa_ceiling, mrpInr, packUnits, perUnitInr,
  productName, brand, source, sourceUrl, asOf, sourceDate, forStrength }`.
- `pmjay` `{ procedure, text, source, url } | null`; `labels` `{ stock, distance }`, `attribution`, in her
  language; `maxKm` 5.

## Data (migration p1, one string)

```sql
CREATE TABLE pincode (pincode TEXT PRIMARY KEY, lat REAL NOT NULL, lng REAL NOT NULL, area TEXT, osm_locality TEXT,
  grp TEXT, source TEXT NOT NULL, source_ref TEXT, area_source_ref TEXT, osm_ref TEXT, note TEXT);
CREATE TABLE pharmacy (id TEXT PRIMARY KEY, name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('pharmacy','jan_aushadhi','hospital')), lat REAL NOT NULL, lng REAL NOT NULL,
  address TEXT, pincode TEXT, phone TEXT, opening_hours TEXT, source TEXT NOT NULL, source_ref TEXT, store_code TEXT,
  hospital_id TEXT REFERENCES hospital(id) ON DELETE CASCADE, demo INTEGER NOT NULL DEFAULT 0);
CREATE TABLE pharmacy_stock (pharmacy_id TEXT NOT NULL REFERENCES pharmacy(id) ON DELETE CASCADE,
  item_key TEXT NOT NULL, in_stock INTEGER NOT NULL CHECK (in_stock IN (0,1)), demo INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL, PRIMARY KEY (pharmacy_id, item_key));
CREATE TABLE medicine_price (id INTEGER PRIMARY KEY, item_key TEXT NOT NULL, generic TEXT NOT NULL,
  strength TEXT NOT NULL, form TEXT NOT NULL, pack TEXT NOT NULL, pack_units INTEGER NOT NULL, mrp_inr REAL NOT NULL,
  per_unit_inr REAL NOT NULL, price_type TEXT NOT NULL CHECK (price_type IN ('jan_aushadhi_mrp','nppa_ceiling','brand_mrp')),
  brand TEXT, manufacturer TEXT, product_name TEXT NOT NULL, source TEXT NOT NULL, source_url TEXT NOT NULL,
  as_of TEXT NOT NULL, source_date TEXT, notes TEXT);
CREATE INDEX medicine_price_key ON medicine_price(item_key);
CREATE TABLE patient_home (patient_id TEXT PRIMARY KEY REFERENCES patient(id) ON DELETE CASCADE,
  pincode TEXT NOT NULL, method TEXT NOT NULL CHECK (method IN ('voice','typed','seed')), set_by TEXT,
  updated_at TEXT NOT NULL);
```

The seed replaces every reference row and only Meenakshi's `patient_home` row. `medicine_price.id` keeps file order.

## Rules

- **Item key.** Generic from `rx.generic` (lower case, salts dropped, aliases: "calcium with vitamin D3" →
  `calcium carbonate + vitamin d3`), else an exact name match (formulary names, aliases, brands, plus Eliquis, Apigy,
  Amlokind, Tramad), never a fuzzy guess. Strength from `rx.strength`, else the text, with the default unit ("650" →
  "650 mg"; "500mg/250IU" → "500 mg + 250 IU"). Form from `rx.form`, else the text, else tablet. Brand from
  `rx.brand`, else a brand named in `drugSpoken` ("Dolo 650" → "Dolo"). An unknown name keys as itself. Rows with
  the same key count once.
- **Priced product** (`resolveKey`): the same key in the price list (exact); else, when the row gives no strength
  or only a combination's first part, the only listed strength for that generic and form (`forStrength` says so).
- **Can sell.** Demo stock of the priced key (else of the row's key, by `demoInStock`). A Kendra also needs a
  generic row, an exact key and a Jan Aushadhi product with it; else reason `exact`.
- **Price.** Kendra: the Jan Aushadhi MRP. Others: the row's brand MRP if listed; else the representative MRP, the
  first `brand_mrp` row for the key in prices.json (the research lists the widely sold brand first).
- **Rank.** Places within 5 km with at least one item; complete ones by distance; then most items, distance, name.
  Each missing item names the nearest listed place that can sell it.
- **Demo stock.** A row per place × priced key, by hash. Then, for 560011: the nearest place with a phone, other
  than the nearest of all, has every priced key (Shriniwas Medicals, 0.5 km); the nearest of all (Banyan Tree's
  pharmacy, 0.2 km) has all but amlodipine 5 mg, which is on both the GP and the discharge lists.
- **PM-JAY note.** `plannedProcedures(note)` or `findProcedures(chiefComplaint)` finds one, and the visit is 0–14
  days old (IST).
- **Spoken pincode.** Native digits become ASCII; digits and number words (English, the six languages' own words,
  romanised Hindi, English said in Tamil script, "double"/"triple", English teens and tens) next to each other form
  a run, any other word ends it ("3rd" too). The first run of exactly 6 digits (not starting with 0) wins, else all
  runs together if they make 6; else nothing, and she is asked again. It is read back digit by digit before saving.
- **Send ahead.** English text: "Prescription for <name>", "<doctor> · <hospital> · <date>", numbered rows as
  prescribed (name as written with its brand and form, dose, frequency, timing, duration, instructions), "For
  <pharmacy>: please keep these medicines ready.", the banner. WhatsApp `https://wa.me/?text=`, SMS `sms:?body=`
  (iOS `sms:&body=`); no number is filled in.
- **Phones.** OSM's field is split on `;`, `,`, `/`; +91, 0 and 0091 prefixes become `tel:+91` and 10 digits;
  toll-free stays; anything else is dropped (then no Call button).

## UI and states (`#/nearby`, basic, existing classes)

Home pincode (input prefilled, Save, mic: listening → processing → heard → read back "5 6 0 0 1 1. Save it?" →
saved; unclear → say it again; no mic → type) · prescription select with its source label and rows as prescribed
(NPPA ceiling as context) · PM-JAY note · Play "Hear the best match" · "Have all N" and "Have some" lists (three
each, the rest under Show all): name as written, kind chip, distance, "Demo stock", each item ✓/✗ with price and
source, total, missing → nearest place, Call, Directions, Send ahead · footnote (straight-line from the pincode
centre, demo stock, attribution). Status texts for no home, unknown pincode, none near, no prescription. Send
ahead: `navigator.share`, else WhatsApp, SMS and Copy (else the text in a box to select). API errors: the app
frame's message and Retry.

## Security and privacy

`requireAccess` on every route; family may set her home, as her language. The pincode is never logged; searches
are not audited. The data has no Jan Aushadhi owner names or mobile numbers (a test checks).

## Test plan

| Level | Test | File |
|---|---|---|
| Unit | Keys (PCM/Dolo/Paracetamol 650, brands, salts, calcium + D3), resolve; haversine; stock rate; ranking, missing, prices, Kendra exactness; send-ahead text, links, tel; spoken pincodes; PM-JAY window | `shared/nearby/*.test.ts` |
| API | Home get/put, 400/401/403; Karthik's list for 560011 (labels, prices, sources); the guarantees for both lists; `visitId` 404; statuses; PM-JAY on a recent TKR visit; seed twice; no owner data | `server/nearby.test.ts` |
| Manual | Karthik → Amma → Nearby → Call, Directions, Send ahead → Tamil → Play | smoke test |

## Decisions

- Banyan Tree's own pharmacy is seeded (fictional, demo, no phone) to show P1.6; no other hospital gets one.
- The total is one pack of each item it can sell (MRP is per pack), with per-tablet prices; no course cost.
- An item not in the price list gets hash stock (any prescription works in the demo); a Kendra never sells it.
- The send-ahead text is English (the pharmacist reads it) and adds "For: <pharmacy>".
- Reference data loads on first use when empty, so an older volume works; Meenakshi's home comes from the seed.
- A representative MRP for a row that names another brand is labelled "typical price, not this brand's".
- The best match is said once per tab, profile, prescription and language when the page has had a tap (the
  browser blocks sound before), else on Play; so switching to Tamil says it again in Tamil.
- `src/me/strings.test.ts` checks only core keys, so the view calls `p1(...)` (a wrapper of `ctx.t`) and its own
  test checks every `p1.*` key it uses.
- `server/nearby/data/` is matched by the root `.gitignore`'s `data/` (meant for `DATA_DIR`), so its files were
  added with `git add -f`; tracked files stay tracked. Suggested for the merge: `data/` → `/data/` in `.gitignore`.

## Docs touched (exact additions, for the merge)

- `docs/system.md` §2, `shared/`: `├─ nearby/    item-key geo demo-stock rank send-ahead contact pincode pmjay-note
  (P1, CH-14; + *.test.ts)`; `server/`: `├─ nearby/    pharmacies.ts (P1 service) reference.ts data/ (JSON + licence
  README)`.
- `docs/system.md` §3: the SQL above, headed "Feature migration p1 (CH-14)". §4: the three API rows above.
- `docs/system.md` §7: "P1 never logs her pincode; places and prices are reference data, stock is demo."
  §8: "Server: `server/nearby.test.ts` (P1 routes, ranking, demo-stock guarantees)."
- `README.md` licence line, append: "Pharmacy places and pincode centres © OpenStreetMap contributors (ODbL 1.0);
  Jan Aushadhi Kendras and prices from PMBI and NPPA ([server/nearby/data/README.md](server/nearby/data/README.md))."
