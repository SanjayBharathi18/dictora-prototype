---
title: Test strategy
purpose: What we test, at which level, and how — including the voice test matrix and the clean-clone gate.
read-when: Writing a design's test plan; before merging; before the finale.
owns: test levels, voice test matrix, clean-clone smoke test, secret scan, latency measurement, tests that must change on purpose
---

# Test strategy

## Baseline (verified 9 Dec 2026)

`npm run check` passes, Prettier is clean and `vite build` works. **38/38** tests pass with `node --test`:

| File | Tests | What it covers |
|---|---|---|
| `server/app.test.ts` | 5 | In-process API (`app.request`, `:memory:` SQLite, seeded demo). Every test passes **`llm: null` and `speech: null`**, so no live-AI or speech path is tested |
| `shared/parse/parsers.test.ts` | 23 | Rules parsers: numbers, quick add, findings, Rx lines, plan router, commands, rules Q&A |
| `shared/clinical/clinical.test.ts` | 10 | Allergy (formulary only), LASA, read-back text, faithfulness, gates, grounding, share message |

Missing entirely:
- client (`src/`) tests;
- e2e tests (CH-08);
- a coverage tool;
- any test with a fake LLM or a fake speech client.

The full gap list is in the [server audit](../discovery/audits/server-audit-2026-12-09.md) Appendix A.4.

## 1. Levels

| Level | Tool | Scope | When |
|---|---|---|---|
| Lint and dead code | `npm run lint` (ESLint 10 + typescript-eslint), `npm run knip` | Syntax-level bugs, unused files, exports and dependencies | Every push (CI) |
| Unit | `node --test` (`shared/**/*.test.ts`, `src/**/*.test.ts`) | Parsers (`shared/parse/*`), clinical rules (`shared/clinical/*`), read-back text, faithfulness, schemas. Pure client helpers (structure queue, `lastIn`, `percentile`, `mergeNotes`) | Every change to `shared/`. Write the failing test first for bugs |
| API | `node --test` (`server/*.test.ts`, in-memory SQLite), on the shared harness `server/test/kit.ts` (`setup()`, a cookie-keeping `browser()`, `signIn()`, `doctorSignIn()`, `logged()`) | Routes, gates (consent, confirm 422, version 409, locked 423), idempotency, limits (413/403/415), usage caps, every platform route; `server/journey.test.ts` runs the knee journey | Every server change |
| API with fakes | Same, plus a **fake `LlmCall`** in `Deps.llm` and `llmMode: "live"`, or a fake `Speech` client or `fetch` | Live-branch grounding, value checks, decimal vitals, model fallback, speech error mapping, the platform's live paths (ask, read upload, read card, summarise, intent, answer, translation, education) | Every change to `server/ai/*`, `server/speech.ts` or a live platform path |
| E2E | Playwright (`npm run test:e2e`; CI job `e2e`) on a zero-key server it starts itself | The doctor's consult flow (`e2e/consult.spec.ts`: consent by tap, Wispr Flow dictation, read-back, confirm, patient sheet), Karthik's patient path (`e2e/patient-today.spec.ts`), the doctor header at 1280 and 1024 (`e2e/doctor-header.spec.ts`) | Every push (CI) and before every merge to `main` |
| Probe | `npm run probe:safety -- <baseUrl>` (`scripts/safety-probe.ts`, CH-04.T14) | What a reviewer might try: off-formulary allergy, Hinglish Rx, consent gate, share response, empty confirm | Locally after each merge; on the live link at T-24 h and on the show morning. **Never during a live demo** |
| Manual voice | Humans, real mics and networks | §2 matrix | Daily 10–12 Dec; full pass on 12 Dec |
| Field | Volunteers | [field-validation.md](../product/field-validation.md) | 10–12 Dec |

## 2. Voice test matrix (manual)

Run the **P0 rows** daily; the full matrix once on 12 Dec. Log failures as `BUG-nnn`.

| ID | Feature | Language(s) | Speaker/mic | Environment | Network | Pass if | P |
|---|---|---|---|---|---|---|---|
| V1 | Conversation capture (ambient) | Hinglish (hi-IN) | Laptop mic | Quiet | Wi-Fi | Turns + Q&A summary correct; English lines present | P0 |
| V2 | Conversation capture | Tamil + English | Lavalier (doctor) + boundary mic | Noisy (chatter at 65–70 dB) | Hotspot | ≥ 80% of turns usable without edit | P0 |
| V3 | Doctor dictation (Diagnosis, Plan) | English with Indian accent | Lavalier | Noisy | Hotspot | Vitals, Dx, Rx rows correct; flags right | P0 |
| V4 | Doctor dictation via **Wispr Flow** | Hinglish | Flow on laptop | Quiet | Wi-Fi | Burst detected, filed, Flow chip shown | P0 |
| V5 | Read-back yes/no | English "yes" / Hindi "haan" / Tamil "aamaam" | Lavalier | Noisy | Hotspot | Accepted ≤ 4 s; "no" opens correction | P0 |
| V6 | Intake (CH-02) | Tamil, Kannada, Hindi | Phone mic, elder voice | Waiting-room noise | Mobile data (3G/4G) | 5 answers recognised; read-back understood; submit ≤ 10 s to doctor | P0 |
| V7 | Interpreter (CH-03) | English ⇄ Tamil | Boundary mic | Noisy | Hotspot | p50 ≤ 4 s; ≥ 9/10 understood | P0 if go |
| V8 | Patient instructions playback | ta, kn, hi, te, bn, mr | Speakers | Hall | Hotspot | Audible, faithful (drug names, numbers) | P1 |
| V9 | Browser-mic fallback (no speech key) | hi-IN | Laptop mic | Quiet | Wi-Fi | "Browser mic" badge; capture works in Chrome | P1 |
| V10 | Commands by voice | "Dictora next / delete last / confirm" | Lavalier | Noisy | Hotspot | Correct action + toast; "delete last" on the Diagnose tab deletes a diagnosis, not a medicine (BUG-035) | P1 |
| V11 | Consent and read-back refusals said politely | Hindi "ji nahi" / "जी नहीं" / "nahi ji", Tamil "illai", Kannada "illa" | Lavalier + patient at the boundary mic | Noisy | Hotspot | Every one is read as **no**; "haan nahi" asks again (BUG-029) | P0 |
| V12 | Stray answers after leaving read-back | "ok", "yes" while dictating on the Plan tab | Lavalier | Quiet | Wi-Fi | No Rx row changes to confirmed (BUG-038) | P1 |

## 3. Rules-parser utterance corpus

Extend `shared/parse/parsers.test.ts` with every utterance that a field session, a rehearsal or a juror probe got wrong.

Known gaps on 9 Dec. These are the CH-04.T5 test list; the expected values are in the [bug backlog](../discovery/bug-backlog.md):

| Utterance | Bug |
|---|---|
| "subah", "subah shaam", "subah dopahar shaam", "dopahar", "roz / rozana", "hafte mein ek baar" | BUG-004 |
| "four times a day": number words become "4", and "4 times" is not matched | BUG-004 |
| "10 din mein do baar 5 din": "din mein" read as a duration, the strength lost | BUG-005 |
| "Vitamin D 60000 hafte mein ek baar 8 hafte": a drug outside the formulary filed as advice | BUG-006 |
| "Give O2 at 2 litres", "pan masala band karo": false medicines | BUG-078 |

"raat ko" (HS), "do baar" (BD), "teen baar" (TDS) and "ek baar" (OD) already work. Keep them in the corpus.

## 3a. Tests that must change on purpose

Some tests pin today's buggy behaviour. When the fix lands, change the test **in the same commit**, and say why in the message.

| Test | Pins today | Changes with |
|---|---|---|
| `server/app.test.ts:174` | `sttProvider: "cloud"` on a fresh start (the committed key) | CH-01.T1 → expect `"browser"` |
| `server/app.test.ts:53-57` | Queue stats cover all days | CH-04.T9 → today only |
| `server/app.test.ts:104, 125, 128` | Confirm body is `{}`; the note may be empty | CH-04.T15 (adds `version`), CH-04.T1 (empty-note gate) |
| `server/app.test.ts:117-119` | The client sets `readBack` and PUTs it | Post-finale (server-side read-back, BUG-071); unchanged for now |
| `server/app.test.ts:68-141` (demo flow) | Scripted `qa` may run without consent | CH-04.T4 → post consent first |
| `shared/parse/parsers.test.ts:101` | Brand "Pan" is recognised | **Must still pass** after CH-04.T5's short-brand rule (it has a strength) |
| `shared/clinical/clinical.test.ts:51` | Faithfulness on Devanagari only | CH-04.T15 adds Bengali and Tamil cases |
| `shared/clinical/clinical.test.ts:69` | Grounding at a 0.6 token-overlap threshold | CH-04.T2: contiguous match and ≥ 0.8 coverage; the existing cases must still pass |

## 3b. Cheap tests to add (no network)

From the server audit, Appendix A.6, each with its owner:

| Test | Owner |
|---|---|
| Fake `fetch` for `server/ai/llm.ts`: 404 → next model; 400 → next model; deadline abort | CH-01.T3 |
| `runStage` with a fake LLM returning an ungrounded Hindi item → dropped | CH-04.T2 |
| Fake LLM returns `durationValue: 7` for "Cetirizine 10 at night" → nulled with a warning | CH-04.T2 |
| Fake LLM returns `spo2: 97.5` → saved as 98, and autosave still works | CH-04.T9 |
| The share response has no `visitId`, `patientId`, `phone` or `mrn` | CH-04.T6 |
| The limiter is keyed by `X-Real-IP` on Railway | CH-01.T4 |
| Oversized audio → 413 before the body is read | CH-04.T8 |
| Overrides keyed by value; a legacy override never hides an allergy | CH-04.T3 |
| Off-formulary penicillin (Cloxacillin, Penicillin V) → red allergy flag | CH-04.T3 |
| `todayIst` at 18:29 and 18:31 UTC | CH-04.T9 |
| The sample consultation in `shared/demo/script.ts` survives grounding with zero drops | CH-04.T2 |
| Migration v1 → v2 on a v1 database file | The first change that adds a migration (CH-01.T5 or CH-02.T1) |

## 4. Clean-clone smoke test (C7) — run on 12 Dec and after CH-01

```sh
git clone https://github.com/SanjayBharathi18/dictora-prototype.git /tmp/dictora-clean
cd /tmp/dictora-clean
docker compose up --build          # no .env
# expect: http://localhost:8080 shows the queue, "Demo data" + "Rules mode" + "Browser mic" badges
# expect: the knee journey runs (specs/quality/knee-journey-runbook.md)
docker compose down -v
```

## 5. Secret scan (C8)

- `npm run secrets:check` (CH-01.R2.3) on every commit; GitHub secret scanning + push protection on.
- One-time history check: `git log -p --all -S "<prefix of old key>"` should only show the removed lines
  after CH-01, and the old key must be **revoked** at the provider (history is not rewritten — ADR-001).

## 6. Latency measurement

- Server logs one JSON line per request with `ms`; speech and LLM calls log their own `ms`.
- `GET /api/demo/status` (CH-01.R5) reports p50/p90 per call type since boot.
- Interpreter go/no-go uses the stopwatch log in [demo-runbook.md](demo-runbook.md) §4.
