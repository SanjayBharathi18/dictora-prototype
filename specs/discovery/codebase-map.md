---
title: Codebase map
purpose: Where things live, how the layers depend on each other, and which files to open for a given change.
read-when: Before starting any task in specs/changes/; when a bug report names a behaviour but not a file.
owns: folder map, layering rules, "where to change X" index, where planned modules go
---

# Codebase map (11 Dec 2026, after CH-17)

This map is for finding your way. It does **not** own facts about behaviour:
- behaviour that is true today → `docs/`, corrected by [current-state.md](current-state.md);
- line-level detail → the two audits:
  - [frontend audit](audits/frontend-audit-2026-12-09.md) §1 for `src/` and the `shared/` files the client uses;
  - [server audit](audits/server-audit-2026-12-09.md) §1 for `server/` and `shared/`.

**Line numbers drift.** The audits and the change designs cite lines as of 9 Dec. Search for the function name before you edit.

## 1. Folders

```
dictora-prototype/
├── server/                   Node ≥ 22.18 runs the .ts directly; Hono; one service (API + dist/ + LLM calls)
│   ├── main.ts · app.ts      boot · the app: middleware, request log, routers, /api/config, /api/demo/reset
│   ├── config.ts · http.ts   env (zod) · Deps, ApiError, body(), the rate limiter
│   ├── guard.ts · hardening.ts · consent.ts · speech.ts · log.ts
│   ├── routes/               auth · me · patients · visits · speech · p4-share · p4-sources · p2-assistant · p3-cover · p1-nearby · p5-similar · demo-journey
│   ├── auth/                 otp · sessions · guard (requirePatient, requireAccess, requireDoctor)
│   ├── platform/             accounts · hospitals · record (her timeline) · panel (the doctor-panel input)
│   ├── record/               share · record (loadRecord) · ask · extract · since · items · reading (the AI reads) · read-upload · summarise-recording · abha-demo · panels
│   ├── patient/              assistant (P2 pipeline) · thread · inbox · translate · education · record-data · since-thread · data/medlineplus.json
│   ├── cover/ nearby/ similar/   P3 · P1 (+ data/: OSM, PMBI, NPPA) · P5
│   ├── ai/                   llm (Gemini REST, model chain, budgets, images) · stage-runner · prompts · platform-prompts · prompt-input · instructions
│   ├── db/                   connection (core + feature migrations) · repos · seed (+ seed-platform, seed-<feature>, seed-journey, seed-helpers) · seed-cli (npm run seed) · migrations/
│   └── test/kit.ts           the API-test harness: setup(), a cookie-keeping browser(), signIn(), doctorSignIn(), logged()
├── shared/                   pure TypeScript for server AND client (no I/O)
│   ├── schemas/              zod: note · llm · api · platform · record · sources · patient · cover · nearby · similar · ask · record-extract
│   ├── parse/                the rules engine: numbers, findings, diagnosis, rx-line, plan-router, commands, qa-rules, quick-add
│   ├── clinical/             formulary · match · enrich (flags) · allergy · stage-patch · gates · verify (grounding) · faithful · readback · share-message
│   ├── record/               item-label (one label per record item, C19) · provenance · view · chunks · retrieve · brief · open-loops · verify-answer · procedures · qr …
│   ├── patient/              emergency (+ emergency-data) · intent · drug-classes (+ drug-classes-data) · answer-templates · record-lines · feeling · dose-line · reminders …
│   ├── cover/ nearby/ similar/   the pure halves of P3, P1, P5
│   ├── time/days.ts          IST days and date shifts (todayIst, istDate, shiftDate)
│   ├── i18n/                 languages + consent text · instructions (patient sheet) · t.ts + ui/<feature>.ts (7 languages)
│   └── demo/                 meenakshi (the knee case) · knee-journey (After surgery shapes) · notes (seed note builders) · script (the Round 2 sample consultation the tests use)
├── src/                      Vite multi-page client, strict TS, no framework; each page's main.ts only wires modules
│   ├── index.html + home/    the doctor's queue, add patient by voice
│   ├── consult/              main.ts (wiring) · store (state, autosave) · load · stages · navigation · render · handlers ·
│   │                         consent · dictation · filing · conversation · voice · dock · commands · shortcuts · edits ·
│   │                         safety · readback · confirm · send · last-visit · language · audit · merge · structure-queue · last-added
│   │   └── views/            one file per panel: tabs · rail · talk · vitals · diagnosis · plan · rx-table · flags · readback · summary · confirm · consent · done · parts
│   ├── me/                   the patient app: main · app · router · ctx · header + views/ (home, record, visit, share, upload, record-visit, talk, nearby*, cover*, similar, family, settings, demo-steps …)
│   ├── record/               the doctor's view of a shared record: claim · access · brief-view · ask-view · timeline-view · source · panels
│   ├── inbox/                the doctor's inbox (P2 forwards and alerts)
│   ├── print/ patient/ pharmacy/ nursing/   one page each
│   ├── voice/                cloud (chunk recorder) · webspeech · speak (TTS seam) · dictation-box (Wispr burst) · mic-dock · level · earcons …
│   ├── lib/                  api · shell (header, badges, banner) · dom (h()) · label-chip · toast · prefs · format · boot …
│   └── styles/               tokens.css (design tokens) · base · components · consult · home · boards · print
├── e2e/                      Playwright: consult (doctor flow) · patient-today (Karthik) · doctor-header; playwright.config.ts
├── scripts/                  secrets-check · safety-probe (npm run probe:safety)
├── prompts/runtime/          LLM system prompts loaded at boot (+ platform/)
├── .github/                  workflows/ci.yml (gate + e2e jobs) · pull_request_template.md
├── eslint.config.js · knip.json · .editorconfig · .nvmrc · LICENSE · CONTRIBUTING.md · SECURITY.md
├── docs/                     current truth (see the AGENTS.md context map)
├── guides/                   human setup guides (Wispr Flow, Docker, accounts)
├── specs/                    spec-driven workflow: constitution, product, discovery, changes, adr, quality, templates
│   └── _internal/            pitch and jury notes. Git-ignored; never push
└── submission/               Round 2 deck and product brief (PDF + HTML)
```

Size today (non-test TypeScript): `src/` ≈ 16.3K lines; `server/` ≈ 11.9K; `shared/` ≈ 24.4K (of which the
`shared/i18n/ui/` dictionaries are ≈ 8K).

After CH-17 no module mixes concerns at more than ~500 lines; the longest files are data (the PM-JAY rule table,
the emergency and drug-class word lists, the dictionaries) and `server/db/repos.ts`.

## 2. Layering rules (confirmed by grep on 9 Dec; keep them true)

```
src/ ──imports──▶ shared/ ◀──imports── server/
  ✗ src/ never imports server/ (and never builtin-keys.ts)
  ✗ shared/ never imports server/ or src/, and does no I/O (no fetch, no fs, no DOM)
```

- **One clinical engine on both sides.** The client runs the same `applyPatch`, `refreshFlags` and `blockingIssues` as the server (`src/consult/store.ts` → `shared/clinical/*`). So a change to a gate or flag in `shared/` changes **both** the confirm API and the on-screen blockers. Test it in `shared/`, then check the consult UI.
- **Boundaries are zod.** Request bodies (`shared/schemas/api.ts`), LLM output (`shared/schemas/llm.ts`) and stored notes (`shared/schemas/note.ts`) are all parsed. Schema changes are **additive with defaults** so that old rows still parse (CH-04.T9 makes reads tolerant).
- **Dependencies are injected.** Routes get `Deps` (`server/http.ts`): `cfg`, `repos`, `llm | null`, `speech | null`, `prompts`. Tests pass `llm: null` and `speech: null` today. A fake `LlmCall` can be injected (see [test-strategy.md](../quality/test-strategy.md) §1).
- **Modes are honest.** Every stage result carries `mode` (`live` or `rules`) and item `provenance`. The UI badges come from `/api/config` plus the per-call mode. Never label rules or scripted output as live (C9).

## 3. Where to change X

| I want to change… | Open first | Also check | Tests |
|---|---|---|---|
| What counts as "yes" / "no" (consent, read-back) | `shared/parse/commands.ts` (`parseYesNo`) | `src/consult/readback.ts` (`waitAnswer`, `runReadBack`), `src/consult/consent.ts` (`askConsent`) | `shared/parse/parsers.test.ts` |
| A voice command ("Dictora next / delete last / …") | `shared/parse/commands.ts` (`TABLE`, `parseCommand`) | `src/consult/commands.ts` (`runCommand`) | `parsers.test.ts` |
| How a spoken prescription is parsed (rules mode) | `shared/parse/rx-line.ts` (`FREQ_MAP`, `TIMING_MAP`, `parseRxLine`) | `shared/parse/plan-router.ts` (`classifyClause`, `parsePlan`), `shared/parse/numbers.ts` | `parsers.test.ts` (Rx lines, plan router) |
| Drug recognition, brands, sound-alikes | `shared/clinical/formulary.ts`, `shared/clinical/match.ts` (`findDrugs`, `bestFuzzy`) | `server/ai/stage-runner.ts` (formulary hints in `renderInput`) | `parsers.test.ts`, `clinical.test.ts` |
| Flags on an Rx row (missing field, allergy, LASA, formulary) | `shared/clinical/enrich.ts` (`computeRxFlags`) | `shared/clinical/allergy.ts` (CH-04.T3, new), `src/consult/views/flags.ts` | `clinical.test.ts`, `allergy.test.ts` |
| What blocks confirm | `shared/clinical/gates.ts` (`blockingIssues`) | `server/routes/visits.ts` (confirm), `src/consult/views/summary.ts`, `src/consult/views/confirm.ts` | `clinical.test.ts`, `server/app.test.ts` (confirm 422) |
| Grounding (drop items not said) | `shared/clinical/verify.ts` (CH-04.T2) | `server/ai/stage-runner.ts` (`ground`) | `verify.test.ts`, the sample consultation's golden test |
| An LLM stage: prompt, contract, fallback | `prompts/runtime/<stage>.md`, `shared/schemas/llm.ts` | `server/ai/stage-runner.ts` (`rulesFor`, `renderInput`), `server/ai/prompts.ts` (`PromptName`), `docs/ai-pipeline.md` | `app.test.ts` with a fake `LlmCall` |
| Model choice, timeouts, fallback chain | `server/ai/llm.ts` (`PER_MODEL_MS`, `RETRYABLE`, loop) | `server/config.ts` (`LLM_MODEL`, `LLM_FALLBACK_MODELS`), `server/ai/model-health.ts` (CH-01.T3, new) | fake `fetch` tests (CH-01.T3) |
| Speech provider calls (STT, translate, TTS) | `server/speech.ts` | `server/routes/speech.ts` (limits, error mapping), `src/voice/cloud.ts`, `src/voice/speak.ts` | runtime checks B1, B7 ([runbook](../quality/demo-runbook.md)) |
| Mic recording, pauses, chunking | `src/voice/cloud.ts` (`createChunkRecorder`, `onAudio`) | `src/consult/voice.ts` (`startCloud`, `stopMic`, `afterMic`), `src/consult/dock.ts`, `src/voice/mic-dock.ts` | `src/voice/level.test.ts` (CH-04.T12); voice matrix V1, V2 |
| TTS playback and stopping | `src/voice/speak.ts` | `src/consult/voice.ts` (`speakOut`) | voice matrix V5, V8 |
| Wispr Flow burst detection | `src/voice/dictation-box.ts` | `src/consult/filing.ts` (`onDictation`), `src/consult/dictation.ts` | voice matrix V4 |
| How a stage result merges into the note | `shared/clinical/stage-patch.ts` (`toPatch`, `applyPatch`) | `src/consult/filing.ts` (`structureMany` → `src/consult/structure-queue.ts`, CH-04.T10) | `clinical.test.ts`, `structure-queue.test.ts` |
| Autosave, versions, 409 | `src/consult/store.ts` (`doSave`, `setNote`) | `server/routes/visits.ts` (note PUT), `server/db/repos.ts` (`notes.put`) | `app.test.ts` (stale PUT 409) |
| Consent | `src/consult/consent.ts` (`askConsent`, `saveConsent`), `shared/i18n/languages.ts` (`CONSENT_TEXT`) | `server/routes/visits.ts` (consent route), `server/consent.ts` (CH-04.T4, new) | `app.test.ts` (consent gate) |
| Read-back | `shared/clinical/readback.ts` (`readBackText`) | `src/consult/readback.ts` (`runReadBack`, `skipReadBack`), `gates.ts` | `clinical.test.ts` |
| The consult screen layout or a panel | `src/consult/render.ts` (the page) and `src/consult/views/<panel>.ts` (one file per panel) | `src/consult/index.html`, `src/styles/consult.css`, `docs/screens.md`, `docs/design.md` | `e2e/consult.spec.ts`; manual at 1280×800 and 1024×768 |
| Colours, type, spacing | `src/styles/tokens.css` | `docs/design.md` (owns the tokens) | visual check |
| Header, badges, banner | `src/lib/shell.ts` (`initShell`, `modeBadges`, `renderHeader`) | `/api/config` in `server/app.ts` | — |
| Queue page, add patient, lookup | `src/home/main.ts`, `src/index.html` | `server/routes/patients.ts` (lookup, quick-add), `shared/parse/quick-add.ts` | `parsers.test.ts` (quick add) |
| Printed sheets | `src/print/main.ts` (`rxSheet`, `labSheet`, `nursingSheet`, `patientSheet`) | `docs/documents.md` | manual print preview |
| Patient take-home page and share | `src/patient/main.ts` | `server/routes/visits.ts` (share), `server/ai/instructions.ts`, `shared/i18n/instructions.ts`, `shared/clinical/faithful.ts` | `app.test.ts` (share), `clinical.test.ts` (faithfulness) |
| Pharmacy / nursing boards | `src/pharmacy/main.ts`, `src/nursing/main.ts` | `server/routes/visits.ts` (`/pharmacy`, `/nursing`, `mark`) | — |
| Database tables, migrations | `server/db/connection.ts` (`MIGRATIONS`) | `server/db/repos.ts`; append a migration at merge time, never edit a merged one | migration test (first change that adds one) |
| Demo data and reset | `server/db/seed.ts`, `shared/demo/{meenakshi,notes}.ts` | `server/app.ts` (`POST /api/demo/reset`, admin-only when hosted), `server/db/seed-cli.ts` (`npm run seed`) | `app.test.ts` (reset guard) |
| Env vars | `server/config.ts` (`Env`) | `.env.example`, `docs/system.md` §6, `guides/docker-setup.md` | `app.test.ts` (keys) |
| Request limits, headers, rate limits | `server/http.ts` (`createRateLimiter`), `server/app.ts` (middleware) | `server/guard.ts` (CH-01.T4, new), `server/hardening.ts` (CH-04.T8, new) | `app.test.ts` |
| Logging | `server/log.ts`, request log in `server/app.ts` | never log transcript text, keys or share codes | — |
| Patient-app text (7 languages) | `shared/i18n/ui/<feature>.ts` | `shared/i18n/t.ts` (`DICTIONARIES`) | `src/me/strings.test.ts`, `shared/i18n/t.test.ts` |
| Sharing: QR, code, her yes, revoke | `server/record/share.ts`, `server/routes/p4-share.ts` | `src/me/views/share.ts`, `src/record/claim.ts` | `server/p4share.test.ts` |
| The next doctor's brief, open loops, ask the record | `shared/record/{brief,open-loops,retrieve,verify-answer}.ts` | `server/record/{ask,extract,since}.ts`, `src/record/{brief-view,ask-view}.ts` | `server/p4share.test.ts`, `shared/record/*.test.ts` |
| Uploads, recordings, ABHA (demo) | `server/routes/p4-sources.ts`, `server/record/{items,reading,read-upload,summarise-recording,abha-demo}.ts` | `src/me/views/{upload,record-visit}.ts`, `src/me/sources/` | `server/p4sources.test.ts` |
| Talk to my prescription (P2): emergencies, intent, answers, forwards, the inbox | `shared/patient/{emergency,intent,drug-classes,answer-templates}.ts` (word lists in `*-data.ts`), `server/patient/assistant.ts` | `server/patient/{inbox,translate,education,thread}.ts`, `src/me/views/talk.ts`, `src/inbox/inbox-view.ts` | `server/p2.test.ts`, `shared/patient/*.test.ts`, `server/demo-journey.test.ts` (who gets a forward) |
| PM-JAY answers (P3) | `shared/cover/{pmjay-facts,pmjay-rules}.ts` | `server/cover/pmjay.ts`, `src/me/views/cover{,-card,-answer,-voice}.ts`, `src/record/panel-cover.ts` | `server/cover.test.ts`, `shared/cover/*.test.ts` |
| Medicines nearby (P1) | `server/nearby/pharmacies.ts`, `shared/nearby/rank.ts` | `server/nearby/data/` (README: sources, licences), `src/me/views/nearby{,-home,-cards}.ts` | `server/nearby.test.ts` |
| Patients like me (P5) | `shared/similar/{similarity,masking,match}.ts` | `server/similar/similar.ts`, `src/me/views/similar.ts`, `src/record/panel-similar.ts` | `server/similar.test.ts` |
| The knee journey: start state, After surgery, Demo steps | `server/db/seed-journey.ts`, `shared/demo/knee-journey.ts` | `shared/demo/meenakshi.ts`, `server/routes/demo-journey.ts`, `src/me/views/demo-steps.ts`, the [runbook](../quality/knee-journey-runbook.md) | `server/demo-journey.test.ts`, `server/journey.test.ts` |
| The browser paths (Playwright) | `e2e/{consult,patient-today,doctor-header}.spec.ts`, `playwright.config.ts` | `package.json` (`test:e2e`), CI job `e2e` | `npm run test:e2e` |
| API tests | `server/test/kit.ts` (setup, browser, sign-in helpers) | the `server/*.test.ts` files that use it | `npm test` |
| Lint, dead code, CI | `eslint.config.js`, `knip.json`, `.github/workflows/ci.yml` | `CONTRIBUTING.md`, AGENTS.md (definition of done) | `npm run lint`, `npm run knip` |

## 4. Where planned modules go

New files that the change designs create. Put new code here, so parallel work doesn't collide.

| Change | New files |
|---|---|
| CH-01 | `server/guard.ts` (client IP, limiters), `server/budget.ts`, `server/metrics.ts`, `server/ai/model-health.ts`, `server/speech-health.ts`, `scripts/secrets-check.ts` |
| CH-02 | `server/codes.ts` (capability codes), `server/routes/intake.ts`, `server/ai/intake-runner.ts`, `shared/parse/intake-rules.ts`, `shared/i18n/intake.ts`, `shared/demo/lakshmi.ts`, `src/intake/` (`index.html`, `main.ts`, `flow.ts`, `view.ts`, `audio.ts`, `outbox.ts`); recorder changes in `src/voice/cloud.ts` |
| CH-03 | `server/interpret.ts` + the interpret route in `server/routes/speech.ts`, `shared/clinical/term-guard.ts`, `src/consult/interpreter.ts`, `src/consult/voice-session.ts` (minimal arbiter) |
| CH-04 | `shared/clinical/verify.ts`, `shared/clinical/allergy.ts`, `server/consent.ts`, `server/hardening.ts`, `src/consult/structure-queue.ts`, `src/consult/last-added.ts`, `src/voice/level.ts`, `src/lib/boot.ts`, `scripts/safety-probe.ts` (was juror-probe.ts) |
| CH-05 | `shared/parse/edit-rules.ts`, `shared/clinical/edit-ops.ts`, `server/ai/edit-runner.ts`, `src/consult/edit-diff.ts` |
| CH-07 | `server/usage.ts`, `server/pricing.ts`, `server/tts-cache.ts`, `shared/i18n/phrases.ts`, `src/voice/trim.ts` |
| CH-08 | Superseded: CH-16 and CH-17 built `e2e/` (three specs) and `playwright.config.ts` |
| CH-09 (built) | `server/auth/`, `server/platform/`, `server/routes/{auth,me}.ts`, `server/db/seed-platform.ts`, `shared/patient/`, `shared/record/provenance.ts`, `shared/i18n/t.ts` + `ui/core.ts`, `shared/schemas/platform.ts`, `shared/demo/meenakshi.ts`, `src/me/`; plus the **scaffold** below |
| Platform seams (built) | `shared/schemas/{ask,record-extract}.ts`, `shared/record/procedures.ts`, `server/ai/platform-prompts.ts` + `prompts/runtime/platform/`, image input in `server/ai/llm.ts`; stubs `server/record/{ask,since}.ts` (CH-10) and `server/patient/since-thread.ts` (CH-12) |
| CH-10 (built) | `server/record/{share,ask,extract,since,record}.ts`, `shared/record/{chunks,retrieve,brief,open-loops,verify-answer,test-names,qr}.ts`, `shared/schemas/record.ts`, `src/record/*` (not the two panels), `src/me/views/share.ts` |
| CH-11 (built) | `server/record/{items,read-upload,summarise-recording,abha-demo}.ts`, `shared/record/demo-files.ts`, `shared/schemas/sources.ts`, `src/me/views/{upload,record-visit}.ts`, `src/public/demo-docs/` |
| CH-12 (built) | `server/patient/{assistant,education,inbox,translate,since-thread}.ts`, `server/patient/data/medlineplus.json`, `shared/patient/{emergency,intent,drug-classes,answer-templates}.ts`, `shared/schemas/patient.ts`, `src/me/views/talk.ts`, `src/inbox/*` |
| CH-13 (built) | `server/cover/{pmjay,read-card,panel}.ts`, `shared/cover/{pmjay-facts,pmjay-rules,parse-cover,draft-request}.ts`, `shared/schemas/cover.ts`, `src/me/views/cover{,-card,-answer,-voice}.ts`, `src/record/panel-cover.ts` |
| CH-14 (built) | `server/nearby/{pharmacies.ts,data/}`, `shared/nearby/{item-key,rank,geo,send-ahead}.ts`, `shared/schemas/nearby.ts`, `src/me/views/nearby{,-home,-cards}.ts` |
| CH-15 (built) | `server/similar/{features,similar,panel}.ts`, `shared/similar/{similarity,masking,explain}.ts`, `shared/schemas/similar.ts`, `src/me/views/similar.ts`, `src/record/panel-similar.ts` |
| CH-16 | `server/db/seed-journey.ts`, `server/routes/demo-journey.ts`, `shared/demo/knee-journey.ts`, `shared/i18n/ui/journey.ts`, `src/me/views/demo-steps.ts`, `server/{journey,demo-journey}.test.ts`, `e2e/patient-today.spec.ts`, `playwright.config.ts`, `specs/quality/knee-journey-runbook.md` |
| CH-17 (built) | `server/test/kit.ts`, `shared/record/item-label.ts`, `shared/time/days.ts`, `shared/demo/notes.ts`, `shared/patient/{emergency,drug-classes}-data.ts`, `server/record/reading.ts`, `src/lib/label-chip.ts`, `src/consult/*` (the split) and `src/consult/views/`, `src/me/views/{cover-*,nearby-*}.ts`, `e2e/consult.spec.ts`, `eslint.config.js`, `knip.json`, `.github/`, `LICENSE`, `CONTRIBUTING.md`, `SECURITY.md` |

**The platform scaffold (CH-09).** Each feature from CH-10 to CH-15 owns one file of each kind, created empty by
CH-09, so parallel builds never edit the same file:

| Concern | Per-feature file | Wired once in |
|---|---|---|
| Schema | `server/db/migrations/{p4share,p4sources,p2,p3,p1,p5}.ts` | `server/db/connection.ts` (`FEATURE_MIGRATIONS`) |
| Routes | `server/routes/{p4-share,p4-sources,p2-assistant,p3-cover,p1-nearby,p5-similar}.ts` | `server/app.ts` |
| Seed | `server/db/seed-{p4share,p4sources,p2,p3,p1,p5}.ts` | `server/db/seed.ts` (`FEATURE_SEEDS`) |
| Patient-app text | `shared/i18n/ui/{p4share,p4sources,p2,p3,p1,p5}.ts` | `shared/i18n/t.ts` |
| Patient-app views | `src/me/views/{share,upload,record-visit,talk,nearby,cover,similar}.ts` | `src/me/main.ts` |
| Doctor panels | `src/record/panel-{similar,cover}.ts`, `server/{similar,cover}/panel.ts` | The CH-10 page and routes |

**Shared by two changes (coordinate):**
- `shared/clinical/term-guard.ts`: CH-03 creates it, and CH-07 reuses it.
- `src/voice/cloud.ts`: CH-02.T5 recorder first, then CH-04.T12, then CH-07.

The exact paths are in each change's `design.md`. If two changes need the same file, the [gap analysis](gap-analysis.md) §2 says who goes first.
