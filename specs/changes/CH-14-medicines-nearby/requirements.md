---
change: CH-14
title: P1 · My medicines nearby
status: In progress
priority: Must
owner: Claude (build), user (test)
depends-on: [CH-09]
constitution: [C1, C7, C9, C10, C11, C13, C15, C19]
---

# CH-14 · P1 · My medicines nearby — Requirements

## Why

After a visit (beat 9, [platform.md](../../product/platform.md) §4.3, §5), Meenakshi (72, Tamil) and her son Karthik
need to know which pharmacy near home has every medicine on her prescription, what it costs, and how to send the
list ahead. Places and prices are real and sourced; stock is simulated and says so [P1.1].

**Out of scope:** live location, reserving, ordering, delivery [P1.2]; real stock (roadmap); any generic or Jan
Aushadhi substitute (C1, P1.3).

## Requirements (EARS)

### CH-14.R1 Her prescription and her home [P1.5, P1.7]
- **R1.1** WHEN she opens Nearby, THE SYSTEM SHALL use her newest confirmed visit that has prescription rows, and
  SHALL let her pick any other such visit.
- **R1.2** THE SYSTEM SHALL keep her home pincode (6 digits, first 1–9) in `patient_home`. She or her family SHALL
  set it by typing it, or by saying it: the digits are taken from the speech, read back and saved after a yes.
- **R1.3** WHERE the demo is seeded, Meenakshi's home SHALL be 560011 (Jayanagar).
- **R1.4** IF the pincode is unknown, or no listed pharmacy is within 5 km, THEN THE SYSTEM SHALL say that the demo
  covers Jayanagar, Bengaluru, and let her change it.

### CH-14.R2 Data [P1.1, C9]
- **R2.1** THE SYSTEM SHALL ship the researched pharmacies (OpenStreetMap), Jan Aushadhi Kendras (PMBI), prices
  (PMBI, NPPA) and pincode centres with their sources and licence notes, loaded by its seed (or on first use when
  its tables are empty).
- **R2.2** Stock SHALL be simulated deterministically (a seeded hash of pharmacy and item, about 75% in stock), and
  every stock line SHALL say "Demo stock".
- **R2.3** WHERE the demo is seeded, near 560011, for her GP prescription and for the discharge prescription
  (contracts.md): a pharmacy within 2 km SHALL have every item, and the nearest pharmacy SHALL miss exactly one.
- **R2.4** Banyan Tree's own pharmacy (fictional, labelled demo) SHALL be ranked like any other [P1.6].

### CH-14.R3 Ranking [P1.4, P1.6]
- **R3.1** THE SYSTEM SHALL list pharmacies with every item first, nearest first; then the others by most items,
  then nearest. Pharmacies with none of her items, or farther than 5 km, SHALL be left out.
- **R3.2** For each missing item, THE SYSTEM SHALL name the nearest listed pharmacy that has it.
- **R3.3** Distances SHALL be straight-line from the pincode centre, and the screen SHALL say so.

### CH-14.R4 Items and cost [P1.3, C1]
- **R4.1** THE SYSTEM SHALL key each row as `generic|strength|form`, so "Paracetamol 650", "PCM 650" and
  "Dolo 650" are one item. A row that names a brand SHALL keep the brand.
- **R4.2** An item's price SHALL be that brand's MRP when the row names a brand the price list has, else the
  representative MRP, each with its source and date. The NPPA ceiling SHALL be shown as context, with its source.
- **R4.3** THE SYSTEM SHALL never offer a substitute. A Jan Aushadhi Kendra SHALL match an item only when the row is
  generic (no brand) and it stocks exactly that generic, strength and form, at the Jan Aushadhi MRP.
- **R4.4** Each pharmacy SHALL show the total for one pack of each item it has, and how many have no price.

### CH-14.R5 Actions [P1.2]
- **R5.1** Call SHALL be a `tel:` link, shown only when the place has a phone number.
- **R5.2** Directions SHALL open a maps link with the place's latitude and longitude.
- **R5.3** Send ahead SHALL open the share sheet with the prescription text (patient, doctor, hospital, date, each
  row as prescribed), else offer WhatsApp, SMS or copy. Nothing SHALL be sent automatically.

### CH-14.R6 PM-JAY note
- **R6.1** WHEN the visit note names a procedure (`plannedProcedures`, `findProcedures`) and the visit is less than
  15 days old, THE SYSTEM SHALL add the PM-JAY 15-day note with its source (p3-pmjay-karnataka.md §5 [P]).

### CH-14.R7 Voice, language and labels (C10, C11, C19)
- **R7.1** THE SYSTEM SHALL speak the top result in her language through fixed phrases ("Apollo Pharmacy, 0.8 km,
  has all 4 medicines."); pharmacy and medicine names stay as written.
- **R7.2** Every string SHALL come from `p1.*` in 7 languages. The prescription SHALL show its source label.
- **R7.3** The pincode mic SHALL show listening, processing, heard, unclear and no-mic states; typing always works.

### CH-14.R8 Access
- **R8.1** Every route SHALL call `requireAccess` (401, then 403). Bad input SHALL answer 400 with a hint; a visit
  that isn't her confirmed visit, 404. Logs SHALL never hold her pincode.

## Voice path, fallback and states (C10, C11, C12)

| Step | Voice path | Fallback | States |
|---|---|---|---|
| Home pincode | Mic → digits → read back → yes/no | Type 6 digits, Save | listening, processing, heard, unclear, no mic |
| Hear the result | Play (once on opening, after a tap) | Read the list | speaking; "no voice" note |
| Call, go, send | the phone's own apps | Buttons | sent / copied toast |

`GET …/nearby` is deterministic (about 40 places × 10 items, no outbound call): ≤ 300 ms, "Loading…" meanwhile.
