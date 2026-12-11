---
change: CH-14
title: P1 · My medicines nearby — Tasks
---

# CH-14 · P1 · My medicines nearby — Tasks

Rules: one task = one commit (`feat(CH-14.T<n>): …`), in order, on `feat/ch14`. Before each commit:
`npm run check`, `npm test`, `npm run format:check`.

- [x] **T1 — Item keys, distance and demo stock**
  - Files: `shared/nearby/item-key.ts`, `geo.ts`, `demo-stock.ts` (+ tests).
  - Done when: "Paracetamol 650", "PCM 650" and "Dolo 650" give one key; brands are kept; the hash gives about
    75% and is stable.
  - Satisfies: R2.2, R3.3, R4.1
- [x] **T2 — Ranking, cost, send-ahead text, contact, spoken pincode, PM-JAY note, shapes**
  - Files: `shared/nearby/rank.ts`, `send-ahead.ts`, `contact.ts`, `pincode.ts`, `pmjay-note.ts` (+ tests),
    `shared/schemas/nearby.ts`.
  - Done when: complete first, then most and nearest; Kendras match only exact generics; texts and links tested.
  - Satisfies: R1.2, R3.1, R3.2, R4.2–R4.4, R5.1–R5.3, R6.1
- [x] **T3 — Data, schema and seed**
  - Files: `server/nearby/data/*`, `server/db/migrations/p1.ts`, `server/nearby/reference.ts`,
    `server/db/seed-p1.ts`, `server/nearby.test.ts`.
  - Done when: the seed runs twice without change; the guarantees hold for the GP and discharge lists near 560011;
    no owner names or mobiles in the data.
  - Satisfies: R1.3, R2.1, R2.3, R2.4
- [x] **T4 — Strings in 7 languages**
  - Files: `shared/i18n/ui/p1.ts`.
  - Done when: the dictionary tests pass (7 languages, same placeholders, `p1.` prefix).
  - Satisfies: R7.2
- [x] **T5 — Service and routes**
  - Files: `server/nearby/pharmacies.ts`, `server/routes/p1-nearby.ts`, `server/nearby.test.ts`.
  - Done when: the API tests pass for home, nearby, statuses, 401/403/404 and the PM-JAY note.
  - Satisfies: R1.1, R1.4, R3.*, R4.*, R6.1, R8.1
- [x] **T6 — The Nearby view**
  - Files: `src/me/views/nearby.ts`.
  - Done when: the smoke test click-path works: prefilled 560011, the list, Call, Directions, Send ahead, Tamil
    Play; the mic states show.
  - Satisfies: R1.2, R3.3, R5.*, R7.1, R7.3

## Coverage check

| Requirement | Tasks |
|---|---|
| R1 | T2, T3, T5, T6 |
| R2 | T1, T3 |
| R3 | T1, T2, T5, T6 |
| R4 | T1, T2, T5 |
| R5 | T2, T6 |
| R6 | T2, T5 |
| R7 | T4, T6 |
| R8 | T5 |

## Log
- 2026-12-11: T1 done. `itemKey()` keys a row as `generic|strength|form` by exact names only (formulary names, aliases, brands, plus Eliquis, Apigy, Amlokind, Tramad; salts dropped; calcium + D3 spellings joined), keeps the brand, defaults the unit and the form; `resolveKey()` maps a row with no strength (or a combination's first part) to the only listed strength, not exact. `haversineKm`, `roundKm`. `demoInStock` = FNV-1a mod 100 < 75 (74.3% over 8,000 test pairs).
- 2026-12-11: T2 done. `rankPharmacies` (≤ 5 km, at least one item; complete by distance, then most items, distance, name; each missing item → nearest listed place that has it; total = one pack of each priced item it can give), `canSell` (a Kendra needs a brand-less, exact row with a Jan Aushadhi product, else `exact`), `priceFor` (Kendra MRP; named brand; else the first listed brand as `representative_mrp`), `ceilingFor`; `rxLine`/`sendAheadText`, wa.me and sms links without a number; `phoneLinks`, `directionsUrl`; `pincodeFromSpeech` (digits and number words in 7 languages), `typedPincode`, `spokenDigits`; `pmjayProcedure` (0–14 days). zod shapes in `shared/schemas/nearby.ts`. 363 tests pass.
- 2026-12-11: T3 done. The three research files copied unchanged to `server/nearby/data/` with a licence README (OSM ODbL, PMBI, NPPA, India Post via api.postalpincode.in; Kendra owners and mobiles left out). Migration p1 (pincode, pharmacy, pharmacy_stock, medicine_price, patient_home). `loadReference` checks the files with zod, adds Banyan Tree Orthopaedic Hospital Pharmacy (fictional, demo, no phone) and writes demo stock (hash; near 560011 the nearest place lacks amlodipine 5 mg and Shriniwas Medicals, 0.5 km with a phone, has all). The seed sets Meenakshi's home to 560011; it runs twice and after a reset without a change. Near 560011 her discharge list gives 7 places with all 7 items (Shriniwas first), then Banyan Tree's pharmacy with 6. 370 tests pass.
- 2026-12-11: T4 done. 70 `p1.*` keys in all 7 languages with the same placeholders: the screen, the mic states, the spoken best match (`p1.say.*`), statuses, price labels, actions, and the server's labels, PM-JAY note and attribution. Names of places and medicines are never translated.
- 2026-12-11: T5 done. `createNearby(d)` (home get/set; `nearby()` keys and dedupes her rows, ranks the places within 5 km of her pincode's centre with the stored demo stock, adds phones, directions, totals, the source label, the PM-JAY note and labels in her language; loads the reference data on first use if empty). Routes `GET|PUT /api/me/patients/:pid/home` and `GET /api/me/patients/:pid/nearby?visitId=&lang=` behind `requireAccess`. API tests: 401/403, Karthik's list for 560011 (Shriniwas Medicals first with all 3, then Banyan Tree's pharmacy missing amlodipine), Tamil labels, 400 language, visitId 404, family sets the home, 400 bodies, unknown_pincode, none_near (560082), no_home, no_rx, pincode not logged, and a discharge visit 3 days old with the PM-JAY note. 378 tests pass.
- 2026-12-11: T6 done. `#/nearby`: home pincode (typed, or said: listening → one moment → I heard → read back digit by digit → saved on yes; unclear and no-mic states), prescription picker with its source label and NPPA caps, PM-JAY note, Play (said once per tab, profile, prescription and language after a tap; else on Play), "Have all N" and "Have some" lists (three each, the rest under Show more), cards with kind, Demo stock, prices and sources, total, missing → nearest, Call (only with a phone), Directions, Send ahead (share sheet, else WhatsApp/SMS/Copy), footnote with the straight-line note and attribution. `src/me/views/nearby.test.ts` checks every p1 key the view uses. Smoke test on :8114 (built app, fresh DATA_DIR): Karthik's sign-in, home 560011, nearby 200 in 16 ms with Shriniwas Medicals first, PUT/GET of another pincode, 401 without a session, the pincode absent from the log. No browser in this container: the view was run against a minimal DOM with the live API responses (English and Tamil): cards, Call/Directions/SMS/WhatsApp links, the send-ahead text, typed-pincode validation, the prescription picker and the spoken phrase "Shriniwas Medicals, 0.5 கிலோமீட்டர் தொலைவில், 3 மருந்துகளும் இருக்கின்றன." 379 tests pass.
