---
change: CH-13
title: P3 · Is it covered here? — Tasks
---

# CH-13 · Is it covered here? — Tasks

Rules: one task = one commit (`feat(CH-13.T<n>): …`), in order. Each passes `npm run check`, `npm test` and
`npm run format:check`.

- [x] **T1 — Fact base and shapes**
  - Files: `shared/cover/pmjay-facts.ts` (+ test), `shared/schemas/cover.ts`.
  - Done when: every [P]/[N] fact of the research is there with tag, URL and date; none is [UNVERIFIED].
  - Satisfies: R1.1, R5.2
- [x] **T2 — Tables, packages and hospital data**
  - Files: `server/db/migrations/p3.ts`, `server/db/seed-p3.ts`, `server/cover/pmjay-packages.json`,
    `server/cover/packages.ts`, `server/cover.test.ts`.
  - Done when: a reset loads both packages, sets both hospitals' `pmjay_json`, leaves Meenakshi with no card, and
    runs twice without harm.
  - Satisfies: R1.2
- [x] **T3 — Rules engine, draft request and the answer phrases**
  - Files: `shared/cover/pmjay-rules.ts`, `shared/cover/draft-request.ts` (+ tests), `shared/i18n/ui/p3.ts`.
  - Done when: the demo case and the edge cases pass in 7 languages; no "you are covered"; closing and desk on
    every answer; ₹65,000 and the phone numbers survive.
  - Satisfies: R3.2, R4.1–R4.5, R5.1–R5.4
- [x] **T4 — Card parse rules and the LLM steps**
  - Files: `shared/cover/parse-cover.ts` (+ test), `server/cover/read-card.ts`,
    `prompts/runtime/platform/read-card.md`, `prompts/runtime/platform/parse-cover.md`, `server/cover.test.ts`.
  - Satisfies: R2.1, R2.3
- [x] **T5 — Service, routes and the doctor panel's server side**
  - Files: `server/cover/pmjay.ts`, `server/cover/panel.ts`, `server/routes/p3-cover.ts`, `server/cover.test.ts`.
  - Done when: the API tests pass with zero keys and with a fake LLM; hidden visits stay out for doctors.
  - Satisfies: R2.1–R2.5, R3.1, R5.5, R6.2
- [x] **T6 — Patient view `#/cover`**
  - Files: `src/me/views/cover.ts`, `src/me/views/cover.test.ts`, `shared/i18n/ui/p3.ts`, `shared/cover/page.ts`
    (+ test).
  - Done when: as Karthik, demo card → TKR at Banyan Tree → the answer, by tap and by voice; Tamil plays.
  - Satisfies: R2.2, R2.4, R2.5, R6.1
- [x] **T7 — Doctor panel `renderCover`**
  - Files: `src/record/panel-cover.ts`, `shared/i18n/ui/p3.ts`.
  - Satisfies: R6.2
- [x] **T8 — Smoke test and log**
  - Files: this file.
  - Done when: the demo check runs on a built server (port 8113) with zero keys.

## Coverage check

| Requirement | Tasks |
|---|---|
| R1 | T1, T2 |
| R2 | T4, T5, T6 |
| R3 | T3, T5 |
| R4 | T3 |
| R5 | T1, T3, T5 |
| R6 | T5, T6, T7 |

## Log
- 2026-12-11: T1 done. `shared/cover/pmjay-facts.ts`: 28 facts from the research's [P] and [N] lines (none [UNVERIFIED]), each with tag, source, https link and date (`dated: source`, or `checked` 10 Dec 2026 when the source has none; three dates checked online: DHO 28 Oct, 97 hospitals 11 Nov, NPPA order 13 Nov 2026), the NPPA cap table, the desk numbers. `shared/cover/format.ts`: ₹ and counts with Indian grouping, dates in her language with Latin digits (C5). `shared/schemas/cover.ts`: card, inputs, LLM contracts, `CoverResult`, `CoverStart`.
- 2026-12-11: T2 done. Migration 1 (`patient_cover`, last 4 only, cascades with the patient; `pmjay_package`).
  `server/cover/pmjay-packages.json` (TKR ₹65,000, THR ₹1 lakh [N], NIE 1 Aug 2025) loaded by `seed-p3.ts`,
  read by `packages(db)`, which falls back to the file when the table is empty. Both hospitals' `pmjay_json` set;
  the desk texts stay as CH-09 seeds them (its test checks them) and "(demo)" is added where shown. 4 tests.
- 2026-12-11: T3 done. `shared/cover/pmjay-rules.ts`: `coverAnswers()` builds the four answers, eligibility,
  checklist, draft and spoken script from fixed phrases (77 `p3.` keys × 7 languages in `shared/i18n/ui/p3.ts`);
  `findPlanned`, `resolveProcedure`, `findReferral`, `findDoctorNote`, `findXray`. The phrases speak of "the record",
  not "you", so the doctor panel uses them too. `shared/cover/draft-request.ts`: the English draft, every line
  sourced or marked "Not found". 17 tests (demo case, public, pilot, no hospital, unknown, no card, under 70, private
  referral, doctor's note and X-ray, 7 languages, never "covered").
- 2026-12-11: T4 done. `shared/cover/parse-cover.ts`: rules for the Ayushman, 70+ Vay Vandana and Arogya
  Karnataka cards and "no card" in 7 languages, native and romanised ("no" about the number keeps the card; "not
  sure" is no answer); the last 4 of a spoken number in any script's digits. `server/cover/read-card.ts`:
  `readCard` (503 with no key, 502 when no model reads it, number masked to its last 4 at once) and
  `parseCoverLlm`; both prompts. 8 tests.
- 2026-12-11: T5 done. `server/cover/pmjay.ts` (card store with who saved it, hospitals, her visits and items as
  evidence, hidden ones left out for a doctor, `start` and `answer`), `server/routes/p3-cover.ts` (the six routes;
  audit `cover_card_saved` / `cover_card_removed`; logs carry mode and found only), `coverPanel` (English for a
  doctor). The demo card's values come from the server and exist only in demo mode. 6 API tests (Karthik's demo
  check, Tamil, 401/403/404/400, rules then fake LLM, photo 503 and masking, nothing she said or no number logged,
  the doctor panel and a hidden visit).
- 2026-12-11: T6 done. `src/me/views/cover.ts`: four steps, each by tap and by voice with its state on screen
  (speaking, listening, one moment, heard, unclear, no mic): the hospital (list, or yes/no per hospital), the
  operation (found in her record with its quote and label, a button each, said, or typed), her card (demo card,
  photo when a key is set, said, or tapped with an optional last 4; always read back and saved only after her yes),
  and the answer (Play/Stop, each line with its [P]/[N] source chips, demo and "not known" marks and record labels,
  eligibility, the checklist, the English draft with Print and Copy, the NPPA caps, all sources, the legend, and
  "Indicative only; the scheme decides" with the desk). "Ask by voice, step by step" runs the missing steps and plays
  the answer. The picks live in the URL, so a language change redraws the same answer. 73 UI keys × 7 languages.
  `shared/cover/page.ts`: the pure helpers. 9 tests (every p3 key the page names exists; each card name in 7
  languages is understood when said back; the read-back with the last 4 digit by digit).
- 2026-12-11: T7 done. `src/record/panel-cover.ts`: `renderCover(host, ctx)` reads
  `GET /api/record-access/:accessId/cover?procedure=` (CH-10 serves it from `coverPanel`) and shows the same four
  answers compactly in the answer's language (English for a doctor): each line with its [P]/[N] source and date, its
  record label and its demo or "not known" mark; eligibility, the checklist (with "n of m papers") and the draft
  request (with Print) fold away; it ends "Indicative only; the scheme decides" with the desk. No access id: a hint,
  no request; 401/403, 404 and other failures each say so. It loads only the p3 dictionary, so the doctor's page
  stays small. 7 more keys × 7 languages; the key-scan test covers the panel.
- 2026-12-11: T8 done. `npm run build`, then the server on port 8113 (`DATA_DIR=/tmp/ch13-data DEMO_MODE=on`, zero
  keys). As Karthik (9000000022): `cover/start` gives both hospitals, TKR planned from Dr Ananya Rao's referral
  (City District, 12 Oct 2026; no default hospital) and the demo card; the demo card saves with `by: family, son,
  you`; TKR at Banyan Tree answers with the referral found, the committee rule, ₹65,000 [N] (1 Aug 2025), the
  checklist (card ✓, referral ✓, Aadhaar to bring, doctor's note and X-ray report unticked), the English draft, the
  desk and "Indicative only; the scheme decides". In Tamil the same answer, with ₹65,000, 1800 425 8330, 14555 and
  Dr Ananya Rao unchanged in the spoken script and Latin digits. Also: 404 for an unknown hospital, 400 for a bad
  language, 401 signed out; Tamil words parsed by the rules; "not sure" → no card; a photo with no key → 503; an
  unknown operation → "I don't have this one yet" with 14555; City District → not listed, no referral needed.
  As Meenakshi (9000000021): the card shows as saved by her son; removed, the answer shows eligibility (age 72).
  The log has `cover_parse` with mode and found only: no words, number or phone. `/me/` and `/record/` serve; the
  panel route answers 404 here until CH-10 merges. Server stopped by its PID. Not run in a real browser (none in
  this environment): the voice and tap paths are checked by type checks, unit tests and these API calls.
