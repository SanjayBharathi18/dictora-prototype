---
change: CH-13
title: P3 · Is it covered here? — Design
docs-touched: [docs/system.md §3 §4 §4.1, docs/ai-pipeline.md (read_card, parse_cover), docs/screens.md (patient app #/cover)]
---

# CH-13 · Is it covered here? — Design

## Overview

A deterministic rules engine (`shared/cover/pmjay-rules.ts`) turns the sourced fact base, the hospital's
`pmjay_json`, her age, her card and her record into four answers. Every line is a fixed phrase from
`shared/i18n/ui/p3.ts` with numbers, amounts, phone numbers and dates as variables (C5), and carries its facts
(tag, date, URL), its record source label (C19) or a demo label (C9). One service (`server/cover/pmjay.ts`) builds
the inputs from the database; `coverPanel` (doctor, via CH-10) and the patient routes both call it.

```
photo ─ read_card (LLM) ─┐           her record (visits, items) ─ evidence ─┐
words ─ parse-cover rules ─ LLM ─┼─ yes/no ─ patient_cover          hospital.pmjay_json ─┤
demo card / tap ──────────┘                       pmjay_package · FACTS · age ─┼─ coverAnswers() ─ 4 answers,
                                                                                checklist, draft, say[]
```

## Components

| Component | File | Responsibility |
|---|---|---|
| Fact base | `shared/cover/pmjay-facts.ts` | 27 facts `{ id, text, tag: P\|N, source, sourceUrl, asOf, dated }`, NPPA cap table, desk numbers, date and ₹ formatters (Latin digits) |
| Rules engine | `shared/cover/pmjay-rules.ts` | `coverAnswers(input) → CoverResult`; `resolveProcedure`; checklist; spoken script |
| Parse rules | `shared/cover/parse-cover.ts` | `parseCover(text) → { scheme, last4 }`, 7 languages, native and romanised, negation → `none` |
| Draft | `shared/cover/draft-request.ts` | `draftRequest(input) → { lines[{label,text,source}], plain }`, English, for the desk |
| Shapes | `shared/schemas/cover.ts` | zod: card, inputs, LLM outputs, `CoverStart`, `CoverResult` |
| Strings | `shared/i18n/ui/p3.ts` | every phrase, 7 languages (machine-quality, needs review; Tamil checked first) |
| Service | `server/cover/pmjay.ts` | card store, packages (table, else the shipped JSON), hospitals, evidence from her record, answers |
| Card reader | `server/cover/read-card.ts` | `readCard(d, image, signal)` and `parseCoverLlm(d, text, signal)`; masks to last 4 at once |
| Panel | `server/cover/panel.ts` | `coverPanel(d, input)` → `CoverResult` (fills the CH-09 stub) |
| Routes | `server/routes/p3-cover.ts` | the API below |
| Data | `server/db/migrations/p3.ts`, `server/db/seed-p3.ts`, `server/cover/pmjay-packages.json` | tables; packages; hospital PM-JAY data |
| Prompts | `prompts/runtime/platform/read-card.md`, `parse-cover.md` | loaded with `platformPrompt()` |
| Patient view | `src/me/views/cover.ts` | hospital → operation → card → answer; voice and tap; print/copy the draft |
| Doctor panel | `src/record/panel-cover.ts` | compact English render of `/api/record-access/:accessId/cover` |

## API contract

Every route calls `requireAccess(c, d, pid)` first (401, then 403). Family may use all of them.

| Method & path | Body → Response | Errors |
|---|---|---|
| `GET /api/me/patients/:pid/cover/start?lang=` | → `CoverStart { hospitals[], procedures[], planned, defaultHospitalId, card, ageYears, readCard, demoCard }` | 400 `invalid_query` |
| `GET /api/me/patients/:pid/cover?hospital=&procedure=&lang=` | → `CoverResult` (audience `patient`). `procedure` is an id or her words (≤ 200) | 400 `invalid_query`, 404 `not_found` (hospital) |
| `POST /api/me/patients/:pid/cover/parse` | `{ text ≤ 300, lang }` → `{ scheme \| null, last4, mode: rules\|live\|none }` | AI rate limit only when the LLM runs |
| `POST /api/me/patients/:pid/cover/card/read` | `{ mime: jpeg\|png\|webp, base64 ≤ 64 KB body }` → `{ scheme, nameOnCard, last4, mode: "live" }` | 503 `llm_unavailable`, 502 `read_failed`, 429 |
| `PUT /api/me/patients/:pid/cover/card` | `{ scheme, last4, nameOnCard, method: photo\|voice\|tap\|demo_card, mode, confirm: { method } }` → `{ card }` | 404 `not_found` (demo card without demo mode) |
| `POST /api/me/patients/:pid/cover/card/remove` | → `{ ok }` | — |

`CoverResult = { status: ok|unknown_procedure|no_procedure, procedure, hospital, card, planned, answers[4]
{ id, title, lines[], closing }, eligibility, checklist[], draft, caps, closing[], say[], facts[] }`. A line is
`{ key, text, kind: fact|demo|record|unknown|advice|step, facts[], record }`. The doctor gets the same object from
`coverPanel(d, { patientId, hospitalId, procedure, audience: "doctor", lang })`.

## Data (feature migration `p3` #1)

```sql
CREATE TABLE patient_cover (patient_id TEXT PRIMARY KEY REFERENCES patient(id) ON DELETE CASCADE,
  scheme TEXT NOT NULL CHECK (scheme IN ('pmjay','vay_vandana','abark','none')),
  card_last4 TEXT CHECK (card_last4 IS NULL OR length(card_last4) = 4), name_on_card TEXT,
  method TEXT NOT NULL CHECK (method IN ('photo','voice','tap','demo_card')),
  read_mode TEXT NOT NULL CHECK (read_mode IN ('live','rules','demo','none')), demo INTEGER NOT NULL DEFAULT 0,
  by_account TEXT, confirm_method TEXT NOT NULL CHECK (confirm_method IN ('voice','tap')),
  confirmed_at TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE pmjay_package (id TEXT PRIMARY KEY, procedure_id TEXT NOT NULL, scheme TEXT NOT NULL,
  state TEXT NOT NULL, rate_inr INTEGER, tag TEXT NOT NULL CHECK (tag IN ('P','N')), source TEXT NOT NULL,
  source_url TEXT NOT NULL, as_of TEXT NOT NULL, fact_id TEXT NOT NULL);
```

- **Never stored or logged:** the card photo, the full card number, her words. `by_account` has no foreign key: the
  card is hers, whoever saved it.
- **Seed** (`seed-p3.ts`): deletes `pmjay_package` and Meenakshi's `patient_cover` row, loads the packages JSON,
  and sets `pmjay_json` for Banyan Tree (`orthopaedics`, not a pilot, desk "Arogya Mitra desk, ground floor")
  and City District Hospital (`general_medicine`, desk "Arogya Mitra desk, OPD block"). The answer shows the
  desk with "(demo)" from the hospital's `demo` flag.
- **Packages fallback:** an empty table (DEMO_MODE off, or a volume seeded before CH-13) reads the shipped JSON.

## Rules (the four answers)

- **Procedure:** her words or an id → `procedureById` or `findProcedures`; else the newest visible confirmed visit
  with `plannedProcedures()`. Unknown → `unknown_procedure`. The default hospital is that visit's, unless the
  procedure was found only in a referral (the referral sends her elsewhere).
- **Evidence** (doctor audience: hidden visits and items left out): a government referral is a `plan.referral` at
  a hospital with `ownership = 'public'` naming the speciality or the procedure; the doctor's note is the newest
  visit naming the procedure outside a referral; the X-ray report is a record item whose extract or title is an
  X-ray of the procedure's joint. Visit text (a findings note) never ticks the X-ray report.
- **Answers:** see requirements R4. The checklist is labelled "usually asked for" and is not a scheme fact (the
  research marks the real document list [UNVERIFIED]). Aadhaar is never in Dictora.
- **Closing:** each answer ends with "Indicative only; the scheme decides" and the desk line; `say[]` is a short
  script of the same fixed phrases.

## UI and states

`#/cover?hospital=&procedure=` keeps the picks, so a language switch redraws the same answer. Sections: hospital
(select; "Is it …?" by voice), operation (planned line with its label; buttons; say it; other), card (saved card
with who saved it; else photo, demo card, say it, tap and last-4), answer (Play; four cards; eligibility; checklist;
draft with Print and Copy; sources). Voice states: speaking, listening, processing, heard, unclear, no mic, plus
"Reading the card…". "Ask by voice, step by step" runs the missing steps (hospital → operation → card) and then
plays the answer. Doctor panel: one card, four compact sections, eligibility, checklist and the draft in
`<details>`.

## Error handling

| Failure | User sees | Recovery |
|---|---|---|
| No key for a photo | Photo button hidden; demo card (demo mode), say it, tap | — |
| LLM fails or can't read the card | "Couldn't read the card…" | Retake, say it, tap |
| Rules can't tell the card | "I didn't catch which card. Tap one below." | Tap |
| Body over 64 KB | The client shrinks the photo first | — |
| No procedure / unknown | "Tell me which…" / "I don't have this one yet…" + desk | Pick another |

## Security and privacy

`requireAccess` on every route; family may save her card (C18 is about doctors). The photo goes to the LLM only,
inline, and is dropped; the reply keeps the last 4 characters. Logs: route, mode and whether a card was found.
Audit `cover_card_saved` / `cover_card_removed` with scheme, method and demo flag only.

## Test plan

| Level | Test | File |
|---|---|---|
| Unit | facts complete, no [UNVERIFIED], https, dates; format | `shared/cover/pmjay-facts.test.ts` |
| Unit | demo case (TKR at Banyan Tree, referral, demo card); public, pilot, no hospital, unknown procedure, no card, under 70, private referral, X-ray; never "covered"; every answer ends with the closing and desk; numbers survive in 7 languages | `shared/cover/pmjay-rules.test.ts` |
| Unit | 7 languages, native and romanised; negation; last 4; native digits | `shared/cover/parse-cover.test.ts` |
| Unit | every line sourced; missing marked; no full number | `shared/cover/draft-request.test.ts` |
| API | seed; start; answer as Karthik; demo card save and audit; parse rules and fake LLM; read card (zero keys 503; fake LLM masks); 401/403; doctor panel hides hidden visits; Tamil | `server/cover.test.ts` |
| Unit | every `p3.` key the view and panel use exists; keys built from a value | `src/me/views/cover.test.ts` |
| Unit | the answer's query; her words → a procedure; the card read back (last 4 digit by digit); each card name in 7 languages is understood when said back | `shared/cover/page.test.ts` |

## Docs-touched (exact additions when merged)

- **docs/system.md §3**, after the CH-09 tables: the two `CREATE TABLE` statements above, then: "`patient_cover`
  (CH-13) holds her PM-JAY card: scheme, last 4 characters only, how it was captured, who confirmed it and when.
  The photo and full number are never stored. `pmjay_package` holds the curated packages (TKR ₹65,000 and THR ₹1
  lakh, AB-ArK [N]), loaded from `server/cover/pmjay-packages.json`. `hospital.pmjay_json` is
  `{ empanelled: string[], pilotNoReferral: boolean, desk: string }` (demo data). Audit types `cover_card_saved`,
  `cover_card_removed`."
- **docs/system.md §4**, the six rows of the API table above, under a "Cover (CH-13)" sub-heading.
- **docs/system.md §4.1**: `503 llm_unavailable` (card photo with no LLM key); `502 read_failed` (no model read
  the card).
- **docs/ai-pipeline.md**: stage `read_card` (photo → scheme, name, number; masked to last 4; 12 s first model) and
  `parse_cover` (after the rules; default budget), prompts in `prompts/runtime/platform/`.
- **docs/screens.md**: the `#/cover` sections and states above.

## Decisions and deviations

- **Dates:** each fact shows its source date; three were checked online on 11 Dec 2026 (DHO 28 Oct 2026; 97
  hospitals 11 Nov 2026; NPPA extension order 13 Nov 2026). Sources with no date show "checked 10 Dec 2026"
  (the research date).
- City District Hospital stays `general_medicine` (CH-09's choice): it referred her; it is not shown as doing TKRs.
- The packages file is `server/cover/pmjay-packages.json`, not under `server/cover/data/` as contracts.md suggests:
  `.gitignore` ignores every `data/` folder, so a file there would never be committed.
- The desk text in `pmjay_json` stays as CH-09 seeds it ("…, ground floor"; CH-09's seed test checks it); the
  brief's "(demo)" is added where the desk is shown, from the hospital's `demo` flag, so it is still labelled.
- Hospital by voice is a yes/no per hospital (robust in 7 languages) rather than name matching.
- The draft is English: it is for the desk. Its frame and the answers are in her language.
- The photo is shrunk in the browser to fit the 64 KB body limit; a larger limit for `…/cover/card/read` in
  `server/hardening.ts` would allow sharper photos (reported, not made).
- The page checks a typed last 4 with a regex that mirrors `Last4`, so zod is not shipped to the patient app; the
  server checks it again with zod (`CardInput`).
- The doctor panel's frame strings are p3 keys shown in the answer's language (English for a doctor), and the
  panel loads only the p3 dictionary, not `t.ts` (which pulls in every feature's), so the doctor's page stays
  small. For the same reason it keeps its own copy of the six source-label chip classes (`LABEL_CHIP` in
  `src/me/views/record.ts` imports the whole patient view).
- Until CH-10 serves `/api/record-access/:accessId/cover`, the panel on this branch shows "Cover is not available
  for this record here" (the route answers 404).
