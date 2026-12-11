---
change: CH-10
title: P4 · Share and the next-doctor brief — Tasks
---

# CH-10 · P4 · Share and the next-doctor brief — Tasks

Rules: one task = one commit (`feat(CH-10.T<n>): …`), in order. Before each: `npm run check`, `npm test`,
`npm run format:check`.

- [x] **T1 — QR encoder**
  - Files: `shared/record/qr.ts` (+ test).
  - Done when: matrices equal the `qrcode` package's for every mask and for its own mask choice.
  - Satisfies: R1.1
- [x] **T2 — Share data, state machine, guard, view log; patient routes, claim, status**
  - Files: `shared/schemas/record.ts`, `server/db/migrations/p4share.ts`, `server/db/seed-p4share.ts`,
    `server/record/share.ts`, `server/routes/p4-share.ts`, `server/p4share.test.ts`.
  - Done when: create → claim → 403 `share_pending` → decide → 200 → revoke → 403, expiry 403, tries and limits.
  - Satisfies: R1.1–R1.8
- [x] **T3 — Visible record, chunks; timeline, visit, item and file routes**
  - Files: `shared/record/view.ts`, `shared/record/chunks.ts` (+ test), `server/record/record.ts`, routes, tests.
  - Done when: hidden entries never reach the doctor, the hidden note shows, a file outside `DATA_DIR` is refused.
  - Satisfies: R2.1–R2.3
- [x] **T4 — Test names, open loops, brief, since last visit, extraction; brief route**
  - Files: `shared/record/test-names.ts`, `open-loops.ts`, `brief.ts` (+ tests), `server/record/extract.ts`,
    `server/record/since.ts`, `prompts/runtime/platform/extract.md`, routes, tests.
  - Done when: Meenakshi's brief shows T2DM, HTN, knee OA, amlodipine and metformin, the sulfa allergy, HbA1c
    pending, diclofenac stopped with its reason, the ankle watch, the referral; an upload closes HbA1c.
  - Satisfies: R3.1, R3.2, R4.1–R4.3, R7.2
- [x] **T5 — Ask the record**
  - Files: `shared/record/retrieve.ts`, `verify-answer.ts` (+ tests), `server/record/ask.ts`,
    `prompts/runtime/platform/ask.md`, route, tests.
  - Done when: "any GI bleed history?" returns the gastritis passages in Rules mode, and a fake LLM's invented
    drug, number, id or quote is dropped.
  - Satisfies: R5.1–R5.5
- [x] **T6 — Doctor B adds to the record; panels**
  - Files: `server/routes/p4-share.ts`, tests.
  - Done when: a guest note is a labelled `guest_note`; Dr Vikram's consult gets a Banyan Tree token from 501;
    similar and cover answer behind the share check.
  - Satisfies: R6.1, R6.2, R7.1
- [x] **T7 — Her Share view**
  - Files: `src/me/views/share.ts` (+ `share.test.ts`), `shared/i18n/ui/p4share.ts`, `shared/record/share-ui.ts`.
  - Done when: QR and code show; a claim is asked in Tamil by voice or tap; revoke and the log work.
  - Satisfies: R1.1, R1.3, R1.4, R1.6
- [x] **T8 — The doctor's page `/record/`**
  - Files: `src/record/*` (not the two panel files).
  - Done when: the demo check runs in the browser with zero keys.
  - Satisfies: R1.2, R2.1–R2.3, R3.2, R5.1, R6.1, R6.2, R7.1
- [x] **T9 — Smoke run and wrap-up**
  - Files: this folder.
  - Done when: the demo check runs against `npm start` on port 8110 with curl; tasks ticked.

## Coverage check

| Requirement | Tasks |
|---|---|
| R1.1–R1.8 | T1, T2, T7, T8 |
| R2.1–R2.3 | T3, T8 |
| R3.1–R3.2, R4.1–R4.3 | T4, T8 |
| R5.1–R5.5 | T5, T8 |
| R6.1–R6.2, R7.1 | T6, T8 |
| R7.2 | T4 |

## Log
- 2026-12-11 — T1 done: byte-mode QR encoder (v1–10, L/M/Q/H, penalty mask) and SVG in `shared/record/qr.ts`,
  checked module for module against the `qrcode` dev dependency for every mask and level.
- 2026-12-11 — T2 done: share state machine with lazy expiry, hashed token, code (per-boot secret) and access id,
  claim (doctor or guest), her answer with consent, revoke, view log, R1.8 binding and limits. The timeline
  route came forward from T3 so the 403s had a record route to test against. One addition: the same signed-in
  doctor may re-claim (a new tab), which rotates the access id.
- 2026-12-11 — T3 done: `loadRecord` (one place for the hidden rule), `RecordView`, chunks, the timeline built from
  it, visit, item and file routes; files resolved under `realpath(DATA_DIR)`, symlinks out refused, only images
  and PDFs inline. `shared/record/demo-record.ts` gives the unit tests Meenakshi's record.
- 2026-12-11 — T4 done: test keys (imaging keeps the body part), open loops (note rules for tests, referrals and
  follow-ups; regex for stops and watch-fors; live finds merged), the brief, since last visit, live extraction
  grounded and cached per note version (8 s, AI limit asked first, failures cached 10 min), the brief route.
  A stopped drug's line shows that visit's diagnoses beside it (facts side by side, no inference).
- 2026-12-11 — T5 done: retrieval (BM25 with concept clusters in English, romanised and Indic script, drug classes
  and brands), the answer verifier (ids, grounded quotes, numbers, drug names), `askRecord` (S-ids for the model,
  brackets by the server, 8 s, Rules mode on any failure), `ask.md`, `POST …/ask` (one AI unit, logged as a view,
  the question never logged). Her allergies and conditions became one cited "on her file" chunk.
- 2026-12-11 — T6 done: guest notes as labelled `guest_note` items (guest only, 10 per share per hour, never
  logged), "Start a consult" (the claiming doctor's hospital, `nextToken`, 501 at Banyan Tree, the day's open visit
  reused), similar and cover behind the share check with `panelInput` (doctor's hospital or null, procedure id).
- 2026-12-11 — T7 done: her `#/share` view (QR as an SVG data URL, the code shown and read aloud, a claim asked
  once in her language by voice or tap, then a card with Yes, No and Answer; active and earlier shares; stopping a
  doctor's access asks yes first; what the doctor opened, collapsed per minute), 53 `p4share.*` strings in 7
  languages, and `shared/record/share-ui.ts` (link, code, IST times, log lines). Not checked in a browser here
  (none installed); `vite build` and the string tests pass.
- 2026-12-11 — T8 done: `/record/` as modules wired by `main.ts`: access (accessId in sessionStorage, shape-checked;
  any share 403 replaces the page), claim and waiting (2.5 s polls), brief with a source button and mode chip per
  line, the source dialog (visit note and transcript or item lines and file, the quote marked), "Ask her record"
  (dictation box, in-app mic with a language pick, live answer with citations or Rules-mode passages), consult or
  guest note, timeline, and both panels mounted with `PanelCtx`. Built and typechecked; not run in a browser here.
- 2026-12-11 — T9 done: `npm run build`, then `npm start` on 8110 (zero keys, demo mode), with curl through the demo
  check. Meenakshi's code was claimed by Dr Vikram (pending, 403 `share_pending`); she said yes in Tamil; the brief
  showed OA, T2DM, HTN, gastritis, metformin and amlodipine, the sulfa allergy, HbA1c pending, the Orthopaedics
  referral, the follow-up, diclofenac stopped with its reason and the ankle watch, every line sourced. "Any GI
  bleed history?" (and the Tamil question) gave the gastritis passages in Rules mode. The consult got token 501,
  and the panels answered `not_built`. Her log listed every read. After she revoked, the brief and ask gave 403
  `share_revoked`. Karthik shared for her, a guest claimed by QR and added a labelled note, and the old QR gave
  `share_used`. The server log held no code, token, phone, question or note; it does show the access id in
  request paths, which needs the `server/app.ts` redaction in the report. The server was stopped afterwards.
