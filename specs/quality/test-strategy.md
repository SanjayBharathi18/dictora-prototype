---
title: Test strategy
purpose: What we test, at which level, and how — including the voice test matrix and the clean-clone gate.
read-when: Writing a design's test plan; before merging; before the finale.
owns: test levels, voice test matrix, clean-clone smoke test, secret scan, latency measurement, tests that must change on purpose
---

# Test strategy

## Baseline (verified 11 Dec 2026, CH-17 final gate)

`npm run check`, `npm run lint`, `npm run knip`, `npm run format:check`, `npm run secrets:check` and `npm run build`
pass. **747/747** tests pass with `node --test`, and **3/3** Playwright specs pass. CI runs all of them on every push.

| Level | Files |
|---|---|
| Unit | 56 in `shared/`, 32 in `src/`, 2 in `scripts/` |
| API (in-memory SQLite, fakes for the LLM, speech and `fetch`) | 24 in `server/` |
| E2E | 3 in `e2e/` |

No automated test covers:
- the live microphone and speaker in a real browser (`getUserMedia`, Web Speech, `speechSynthesis`). The unit tests
  cover the pure helpers around them, and the voice matrix (§2) covers the rest by hand;
- the Docker image. CI runs `npm run build`, not `docker build`; the clean-clone test (§4) covers it by hand;
- coverage. No coverage tool is set up.

## 1. Levels

| Level | Tool | Scope | When |
|---|---|---|---|
| Lint and dead code | `npm run lint` (ESLint 10 + typescript-eslint), `npm run knip` | Syntax-level bugs, unused files, exports and dependencies | Every push (CI) |
| Unit | `node --test` (`shared/**/*.test.ts`, `src/**/*.test.ts`, `scripts/**/*.test.ts`) | Parsers (`shared/parse/*`), clinical rules (`shared/clinical/*`), read-back text, faithfulness, schemas. Pure client helpers (structure queue, `lastIn`, `percentile`, `mergeNotes`) | Every change to `shared/`. Write the failing test first for bugs |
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
| V6 | Intake (CH-02) | Tamil, Kannada, Hindi | Phone mic, elder voice | Waiting-room noise | Mobile data (3G/4G) | 5 answers recognised; read-back understood; submit ≤ 10 s to doctor | Parked (A8) |
| V7 | Interpreter (CH-03) | English ⇄ Tamil | Boundary mic | Noisy | Hotspot | p50 ≤ 4 s; ≥ 9/10 understood | Parked (A8) |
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

Some tests pin today's behaviour on purpose. When the fix lands, change the test **in the same commit**, and say why
in the message. The pins listed on 9 Dec changed with their fixes (CH-01.T1, CH-04); one is left:

| Test | Pins today | Changes with |
|---|---|---|
| `server/app.test.ts:106` | The client sets `readBack` on each row and PUTs the note | The server-side read-back (BUG-071, post-finale) |

## 3b. Cheap tests to add (no network)

The 9 Dec list from the server audit (Appendix A.6) has landed. Its tests are in `server/ai/llm.test.ts` (next model,
budgets, deadline), `shared/clinical/verify.test.ts` (grounding drops, duration and the sample consultation),
`server/app.test.ts` (decimal SpO2, the share response's keys, 413 before buffering), `server/guard.test.ts`
(`X-Real-IP`), `shared/clinical/` (allergy overrides, off-formulary penicillin), `shared/time/days.test.ts` (IST at
18:29 and 18:31 UTC) and `server/db/connection.test.ts` (migrations). Add new ones here with an owner.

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
- CH-01.T7 (open) adds `GET /api/demo/status` with p50/p90 per call type since boot. Until then, read `ms` from the log.
- Interpreter go/no-go uses the stopwatch log in [demo-runbook.md](demo-runbook.md) §4.
