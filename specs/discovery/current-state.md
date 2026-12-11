---
title: Current state (as-is baseline)
purpose: What Dictora actually is and does on 9 Dec 2026, verified by running it and reading the code, so every change starts from facts.
read-when: First file to read before planning or building anything for the finale.
owns: verified as-is behaviour, quality baseline, deploy state, "docs you cannot trust yet"
---

# Current state (as-is), 9 Dec 2026

Baseline: commit `c1a1391` (1 Dec 01:07 IST), the Round 2 submission.

> **Since 11 Dec** the judge tour, its scripted consultation and the "Reset demo data" button are removed (A9,
> CH-17). Lines below that mention them describe 9 Dec.

Verified by:
- running the server locally with no keys (`DEMO_MODE=on`, rules mode) and calling every route;
- running the test suite;
- calling the parsers directly;
- two code audits ([frontend](audits/frontend-audit-2026-12-09.md), [server/shared](audits/server-audit-2026-12-09.md)).

## 1. In one paragraph

Dictora is a **voice-first OPD scribe**. A doctor runs a consultation by voice: consent, a two-language conversation, dictated findings, diagnosis and plan, and a checked prescription. Dictora files everything into a structured note, reads every medicine back, and blocks confirm until safety checks pass. It then hands off to the patient (spoken instructions in seven Indian languages, WhatsApp/SMS text, a QR replay page), the pharmacy and the nurse board.

Under the hood:
- One Node service: Hono, SQLite and the built Vite pages.
- Gemini for structuring, with rule-based parsers as the fallback.
- Sarvam for Indian-language speech, with the browser mic as the fallback.
- Wispr Flow for desktop dictation into every text box.

It runs with zero keys.

## 2. What runs today

| Surface | What works (verified) | Notes |
|---|---|---|
| **Queue** `/` | Today's queue and history ("Previous queue"); stats (waiting, seen, average time, minutes saved vs a 4-min baseline, AI-edit rate); add a patient by voice or Wispr Flow (quick-add → returning-patient lookup); reset demo; start judge tour | The "Wispr dictations" stat is computed by the API but **never shown** |
| **Consult** `/consult/?visit=` | Stages Q&A → Diagnosis → Plan → Review → Send; spoken consent in the patient's language; ambient conversation capture (cloud speech chunks or Web Speech); dictation box with Wispr burst detection; voice commands with the "Dictora" wake word; read-back loop; confirm gate; Send tab (QR, WhatsApp, SMS, copy, spoken instructions) | Since CH-17, `src/consult/main.ts` only wires modules (consent, voice, filing, read-back, confirm, send …) and `src/consult/views/` has one file per panel |
| **Print** `/print/` | A5 Rx, lab slip, nursing sheet and patient sheet; DRAFT stamp before confirm; QR | `doc=all` not implemented |
| **Pharmacy** `/pharmacy/` | Today's confirmed Rx cards, "Play for patient", teach-back mark, dispensed mark; 10 s poll | Shows the full name (docs say first name) |
| **Nursing** `/nursing/` | Pending and Done task cards; 10 s poll | — |
| **Patient** `/patient/?c=` | Take-home page by share code: instructions in a chosen language, Play button | Receives the internal `visitId` (BUG-007) |
| **Judge tour** | Scripted 9-step Hindi story (Ramesh, token 14), about 2–2.5 min, no mic needed | Fragile on stage: see BUG-013…019, 039 |

## 3. Modes and badges

| Mode | When | What changes |
|---|---|---|
| Rules | No `GEMINI_API_KEY` (or `LLM_MODE=rules`) | Deterministic parsers fill vitals, Rx, tests and advice. Badge "Rules mode" |
| Live AI | Gemini key set | Stages `qa`, `findings`, `diagnosis` and `plan` go to Gemini, with grounding. A failure falls back to rules with the warning "AI unavailable — used quick rules". **The header badge does not change at runtime** (docs drift D-17) |
| Scripted | The tour transcript matches the fixture exactly | Only the Q&A stage has a fixture. The other tour stages use rules or live |
| Cloud speech | A speech key is set (today: also the **committed** key unless `USE_BUILTIN_KEYS=off`) | `/api/speech/*` works; badge "Cloud speech" |
| Browser mic | No speech key | Web Speech in Chrome/Edge; `/api/speech/*` returns 503 `speech_unavailable` |

## 4. Verified behaviour (local, zero keys)

**Works as designed:**
- **Confirm gate:** a missing field, allergy or not-in-formulary flag returns 422 `blocked` with the list of blocking issues.
- **Note versioning:** a stale version returns 409 `version_conflict`; confirm is idempotent with a key.
- **Allergy cross-check:** penicillin allergy → amoxicillin and Augmentin get a red flag. LASA and missing-field amber flags work.
- **Grounding:** live-mode items without a `sourceText` found in the input are dropped, with the warning "Dropped N item(s) not found in what was said".
- **Outputs on confirm:** nursing task created, pharmacy card, share code, patient instructions (Kannada template verified).
- **Health:** `/healthz` and `/readyz`; `x-request-id`; `nosniff`, `referrer-policy`, `permissions-policy: microphone=(self)`; one JSON log line per request with `llmMode`.
- **Zero-key boot:** a clean start without `.env` shows the queue with the "Demo data", "Rules mode" and "Browser mic" badges.

**Broken or missing** (details and fixes in the [bug backlog](bug-backlog.md)):
- **Security:** the speech key is committed (BUG-001). The live link runs in Rules mode (BUG-002).
- **Consent:** consent is checked only in the browser (BUG-003).
- **Rules parser:** Hindi time words (BUG-004), "N din mein" (BUG-005), unknown drugs filed as advice (BUG-006).
- **Privacy:** `visitId` leaks through the share page, and the visit API has no auth (BUG-007).
- **Judge tour:** it restarts, races and duplicates data (BUG-013…019).
- **Voice lifecycle:** hidden recording, TTS playing into the mic, "ji nahi" read as yes (BUG-016, 017, 029, 031, 032).
- **Data integrity:** overwrites and silent save failures (BUG-020…028).

## 5. Quality baseline

| Check | Result (9 Dec) |
|---|---|
| `npm run check` (tsc, server + client) | Pass |
| `npm test` (`node --test`, shared + server) | **38 / 38 pass** |
| `npm run format:check` | Pass |
| `npm run build` (Vite) | Pass |
| E2E tests | **None** (Playwright planned in docs/plan.md M5; not built). See CH-08 |
| CI | **None** |
| Secret scanning | **None** (a key is committed). See CH-01 |

## 6. Deployment

- **Docker:** a multi-stage `node:22-slim` image runs as user `node` with `HEALTHCHECK /healthz` and `CMD node server/main.ts`. `docker-compose.yml` exposes `8080`, uses an optional `env_file: .env` and a named volume `dictora-data`. This meets the hackathon gate (one command, no keys, no `.env` needed).
- **Railway:** Dockerfile builder, health check `/healthz`, volume `/data`. The live link is up but runs in **Rules mode** (no Gemini key on the host). It uses the committed speech key.
- **Public URL:** `PUBLIC_URL`, else `https://$RAILWAY_PUBLIC_DOMAIN`, else `http://localhost:$PORT`. Locally, QR codes point at localhost (BUG-042).

## 7. Repository facts

| Fact | Value |
|---|---|
| Commits | 5, from 30 Nov 22:30 to 1 Dec 01:07 IST. The first commit adds almost everything (128 files) |
| Code size | `src/` ≈ 8,100 lines (2,300 of them CSS); `server/` + `shared/` ≈ 5,900 lines |
| Docs | `docs/` (13 files, one owner per fact), `prompts/`, `guides/`, `AGENTS.md` (hard rules) |
| Runtime prompts | `prompts/runtime/*.md`. `intake.md` and `edit.md` exist but are **not loaded** (`server/ai/prompts.ts`) |
| Seed | 6 patients, including **Lakshmi** (token 15, 62 F, Tamil, hypothyroid, no allergy on file) and **Ramesh** (token 14 tour patient, penicillin allergy) |

## 8. Planned in docs but not built

| Item | Where it is described | Status |
|---|---|---|
| Patient voice intake (kiosk / phone) | `docs/voice-flows.md` §10, `docs/screens.md`; prompt `intake.md` | Not built (no route, page or DB column). **CH-02** |
| Voice edits | prompt `edit.md` | Not built. **CH-05** |
| Interpreter (push-to-talk) | — (new for the finale) | **CH-03** |
| Low-confidence word underline | voice-flows §11 | Not built |
| Offline drafts + "will sync" badge | voice-flows §11 | Not built (BUG-023) |
| "→ Section" move chip | screens §2.4 | Toast only |
| Wispr chip on items + Wispr stat | integration §1.1 | Stat computed, not shown (CH-06.T12) |
| Unknown-command help toast | voice-flows §11 | Not built |
| Segment batching every 3 s | system §4 | One POST per segment |

## 9. Docs you cannot trust yet

CH-04's docs task (T13) went through this list on 9 Dec. Each item is marked below; the
audits carry the same marks (frontend §4, server §3). Where a doc and the code still
disagree, **the code wins**.

- **`docs/system.md` §4 (API):**
  - There is no `GET /visits/:id/note`; use `GET /visits/:id`. — **Fixed** (docs).
  - Confirm returns `{visit, shareCode, shareUrl}`. — **Fixed** (docs).
  - Undocumented but used: `/visits/:id/mark`, `/visits/:id/audit`, `/ai/quick-add`, `/demo/tour`. — **Fixed** (docs).
  - Documented but missing: `/api/stats/today`, `/api/ai/edit`, `StructureInput.context`. — **Fixed** (docs say they don't exist).
  - A 409 is handled by overwriting, not by refetch and re-apply. — **Fixed** (code: three-way merge; docs describe it).
- **`docs/screens.md`:**
  - The tour button is always shown (not only with `DEMO_MODE`). — **Fixed** (code, BUG-019: shown only with `DEMO_MODE=on`; docs match).
  - Coach has no Next. — **Fixed** (docs: Pause / Resume / Exit).
  - Q&A rows have no edit and don't show the original text. — **Fixed** (docs).
  - Confirm is always enabled and checks on click. — **Fixed** (docs, with the blocking list).
  - Pharmacy shows the full name. — **Fixed** (docs).
  - Nursing has no voice "done" and no inline vitals. — **Fixed** (docs).
- **`docs/voice-flows.md`:**
  - Answer windows are 7 s / 5 s (not 6 s / 4 s). — **Fixed** (docs).
  - `delete_last` always deletes the last Rx row. — **Fixed** (code: the newest item on the current tab; docs match).
  - "repeat" only replays read-back. — **Fixed** (docs). An unclear answer during the read-back still waits for a tap (code).
  - There is no cloud→browser fallback. — **Fixed** (code, BUG-033; docs match).
  - There is no unknown-command help. — **Fixed** (docs: the words stay as content).
  - Consent texts live in `shared/i18n/languages.ts`. — **Fixed** (docs).
- **`docs/design.md`:**
  - The mic dock has no language pills. — **Fixed** (docs).
  - AI-draft markers stay after confirm. — **Fixed** (code, BUG-055; docs match).
  - Touch targets are 28–44 px. — **Fixed** (code, BUG-060: ≥ 48 px on touch screens; docs match).
  - Raw hex colours appear in the CSS. — **Left open**: a code rule (AGENTS code rule 8), not a doc fact.
- **`docs/integration.md`:**
  - Burst detection uses `inputType`, not "≥ 3 words in 50 ms". — **Fixed** (docs).
  - The box is not re-focused after each dictation. — **Fixed** (docs: focus on tab entry only).
- **`docs/demo.md`:**
  - Scripted talk plays at 5.5 words/s. — **Fixed** (docs).
  - Only a Q&A fixture exists (there is no `fixtures/` folder). — **Fixed** (docs).
  - The end card has no Reset. — **Fixed** (docs).
- **`AGENTS.md` code rules:** `consult/main.ts` is not "wiring only", `ApiErr` is a class, responses are cast rather than zod-validated on the client, and `api()` has no timeout. — `api()` has timeouts (15 s, AI 30 s; BUG-036), and `consult/main.ts` is wiring only since CH-17. `ApiErr` and the client-side casts stand.

## 10. What this means for the finale

1. The core consult and its safety gates work. **That is the foundation we demo; don't rewrite it.**
2. The fastest wins are operational: keys, Live AI on the live link, and a tour that can't break on stage (CH-01, CH-06.R9).
3. The new story (intake + interpreter) needs a few shared fixes first: recorder lifecycle, TTS stop, the yes/no parser, merge-on-409. These are listed as prerequisites in CH-02, CH-03 and CH-04.
4. See [gap-analysis.md](gap-analysis.md) for each finale capability against today, and the [risk register](risk-register.md) for what could still go wrong.
