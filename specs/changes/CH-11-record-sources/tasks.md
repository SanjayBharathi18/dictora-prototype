---
change: CH-11
title: Record sources — Tasks
---

# CH-11 · Record sources — Tasks

Rules: one task = one commit (`feat(CH-11.T<n>): …`), in order. Each passes `npm run check`, `npm test` and
`npm run format:check`.

- [x] **T1 — Shapes, pure helpers, demo documents**
  - Files: `shared/schemas/sources.ts`, `shared/record/sources.ts` (+test), `shared/record/demo-files.ts`
    (+test), `src/public/demo-docs/*.svg`.
  - Done when: every demo extract parses, every line is on its printed page, the helpers are tested.
  - Satisfies: R1.2, R2.1, R2.3, R3.1, R4.4
- [x] **T2 — Store, list, view and serve uploads**
  - Files: `server/db/migrations/p4sources.ts`, `server/record/items.ts`, `server/routes/p4-sources.ts`,
    `server/hardening.ts`, `server/p4sources.test.ts`.
  - Done when: a zero-key upload is stored, "not read", in the timeline, its file served only with access.
  - Satisfies: R1.2, R1.4, R1.6, R1.7, R5.1
- [x] **T3 — AI reading of uploads**
  - Files: `server/record/read-upload.ts` (+test), `prompts/runtime/platform/read-upload.md`, routes, tests.
  - Done when: a fake LLM's extract is stored `live`; a failure is stored `failed` and can be read again.
  - Satisfies: R1.3, R1.5
- [x] **T4 — Demo files, ABHA (demo), seed**
  - Files: `server/record/abha-demo.ts`, `server/db/seed-p4sources.ts`, routes, tests.
  - Done when: Meenakshi has the X-ray, the old prescription and two ABHA records with the right labels; a new
    profile links ABHA once; the picker adds a demo file.
  - Satisfies: R2.1, R2.2, R3.1–R3.3, R5.1
- [x] **T5 — Her recording: consent, lines, finish, grounded summary**
  - Files: `server/record/summarise-recording.ts` (+test), `prompts/runtime/platform/summarise-recording.md`,
    routes, migration, tests.
  - Done when: no consent → 400; lines dedupe by `seq`; a fake summary keeps only grounded lines.
  - Satisfies: R4.1, R4.3, R4.4
- [x] **T6 — Patient app: upload, demo picker, ABHA, item view**
  - Files: `shared/i18n/ui/p4sources.ts`, `src/me/views/upload.ts`, `src/me/sources/*`.
  - Done when: the demo checks 1–3 pass in the browser as Karthik.
  - Satisfies: R1.1, R1.4, R1.5, R2.2, R3.2, R5.2
- [x] **T7 — Patient app: record a visit**
  - Files: `src/me/views/record-visit.ts`, `src/me/sources/recorder.ts`, strings.
  - Done when: demo check 4 passes with the browser mic; typed lines work without a mic.
  - Satisfies: R4.1, R4.2, R4.5
- [x] **T8 — Smoke test and log**
  - Do: build, run on port 8111 with zero keys, walk the four demo checks with curl; tick the tasks.

## Coverage check

| Requirement | Tasks |
|---|---|
| R1 | T1, T2, T3, T6 |
| R2 | T1, T4, T6 |
| R3 | T1, T4, T6 |
| R4 | T1, T5, T7 |
| R5 | T2, T4, T6 |

## Log

- T1: shapes (`shared/schemas/sources.ts`), pure helpers and five fictional demo documents rendered as
  text-on-paper SVG; 16 new tests (344 in all).
- T2: migration (`abha_link`, `recording_session`), `server/record/items.ts`, upload, list, item and file
  routes, the 8 MB body limit for uploads; 3 API tests (347 in all).
- T3: `read_upload` with a lenient answer shape (`LlmExtract` → `fromLlm`), the read route (live, or failed
  with a reason, tried again), its prompt; 6 new tests (353 in all).
- T4: seed (her X-ray, old prescription, ABHA link and two ABHA records, papers in DATA_DIR, orphans swept),
  the demo picker and ABHA (demo) routes; 4 new tests (357 in all).
- T5: recording routes (consent first, numbered batches, finish), `summarise_recording` with grounding, the
  read route for a recording's summary again; 6 new tests (363 in all).
- T6: `#/upload` (photo downscaled on the phone, PDF checked, store then read, spoken result), "Try a demo
  file", ABHA (demo), the item view (`?item=`); 67 strings in 7 languages; 6 new tests (369 in all).
- T7: `#/record-visit` (the doctor's yes by tap, her yes by voice or tap, then cloud speech, the browser's
  recognition or typing; lines sent in numbered batches with retries; Stop, finish, spoken result), "Stop and
  save" for a recording left open (`durationSec` null); 41 more strings (108); 5 new tests (374 in all).
- T8: `npm run build`, then port 8111, zero keys, `DEMO_MODE=on`, curl with cookie jars. (1) Karthik: the X-ray
  (demo) with its 2 impression and 3 finding lines, the old prescription and both ABHA records, labelled, in
  the timeline; the SVG file served `private, no-store`, 401 without a session. (2) A photo uploaded by
  Meenakshi and by Karthik: stored "· not read", read → 503 "needs a key", file opens, she hides it (family
  403). (3) "Try a demo file": the CBC added pre-read (201), again → `existing` (200). (4) A recording: 400
  without her yes; then 2 batches (one sent twice, kept once), finish → words kept, "not summarised", stt
  browser + typed, in her timeline; lines after the end → 409. A demo reset sweeps the uploads and restores
  the seeded papers. No words, phone numbers or codes in the log. Not checked: the screens in a browser (no
  browser here), the SVGs by eye, any keyed path live.
- Commits: c30d34b (docs), 5055987 (T1), f7ea248 (T2), a5f0992 (T3), a96ff1d (T4), 55defbc (T5),
  342e6f4 (T6), cea8c3b (T7).
