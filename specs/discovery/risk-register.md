---
title: Risk register
purpose: What can stop Dictora from winning on 13 Dec, how likely it is, and what we do about it.
read-when: Daily stand-up 10–12 Dec; before cutting scope; before the finale.
owns: RISK-nn IDs, likelihood/impact, mitigations, triggers and contingencies
---

# Risk register

Snapshot from 9 Dec 2026, built from our own testing, the [bug backlog](bug-backlog.md) and the [hackathon research](../../docs/brief.md).

Scales:
- Likelihood (L) and impact (I): **H** high, **M** medium, **L** low.
- Owner roles are from [finale-prd.md](../product/finale-prd.md): **R1** voice/frontend, **R2** server/AI/infra, **R3** product/pitch/QA.

## Top risks (work these first)

1. **RISK-01:** the speech key is public. Revoke and rotate it today.
2. **RISK-02:** the live link runs in Rules mode. Set the Gemini key on Railway today.
3. **RISK-22:** text-to-speech may be sending the wrong language parameter. Check it today with the team's own key (CH-01.T0, check B1).
4. **RISK-21:** several judges on the live link can break each other's runs. Ship CH-01.T10, and give the stage its own instance. (The tour that deleted a shared visit is gone: A9.)
5. **RISK-03:** we don't know whether we may code before the finale. Ask the organisers today.
6. **RISK-06:** closed on 11 Dec: the judge tour is removed (A9).
7. **RISK-07:** the scope is too big for 3 days. Keep the cut order in [gap-analysis.md](gap-analysis.md) §4 and the go/no-go gates.

## Register

| ID | Risk | L | I | Owner | Mitigation (planned) | Early warning | Contingency on the day |
|---|---|---|---|---|---|---|---|
| RISK-01 | The Sarvam key in `server/builtin-keys.ts` is in a **public** repo. It can be abused (credits drained) or auto-revoked by the provider, and speech dies on stage | H | H | R2 | CH-01.R2: delete the file, revoke and rotate, add a secret scan; use a separate stage key and a rate-limited live-link key ([ADR-001](../adr/ADR-001-remove-committed-speech-key.md)) | Sarvam dashboard shows usage we did not make; 401/403 from `/api/speech/*` | Browser mic; spare key in the password manager |
| RISK-02 | The live link shows **Rules mode** (no Gemini key on Railway), so judges who open it see weaker structuring | H (today) | H | R2 | CH-01.R1: set the key; CH-01.R3: startup model self-test; badge shows the real mode | `/api/config` returns `llmMode: "rules"` on the live link | Say so honestly; the rules engine still fills vitals and Rx |
| RISK-03 | Finale rules forbid code written before 13 Dec, or it must be built on site. Our Plan A (build 9–12 Dec) breaks | M | H | R3 | Ask Discord / `wispr.support@scaler.com` **today**; keep [Plan B](../product/finale-prd.md) ready (everything behind flags, tasks sized for on-site work) | Organiser reply; Round 3 appears in the rounds API | Ship only what the rules allow; demo the rest as specs |
| RISK-04 | Venue network: Wi-Fi drops, captive portal, or a shared NAT puts every judge in one rate-limit bucket (40 AI calls/min, 120 speech calls/min per IP) | H | H | R2 | Two hotspots on different carriers; `TRUST_PROXY` + per-session limits (CH-01.R4); `api()` timeouts and safe JSON (CH-04.T11) | Spinners over 5 s; 429s in the log | Hotspot; carry on in Rules mode, typing where speech fails |
| RISK-05 | Hall noise: the voice detector never hears a pause, so chunks run to the 24 s cap, answers time out and ambient capture gets garbled | H | M | R1 | Lavalier and boundary mics; push-to-talk interpreter (CH-03); noise-floor fix and a 12 s cap (CH-04.T12) | V2/V3 rows in the [voice test matrix](../quality/test-strategy.md) fail in a noisy rehearsal | Push-to-talk / tap answers; type with Wispr Flow |
| RISK-06 | **Closed 11 Dec: the tour is removed (A9, CH-17).** The judge tour restarts after Exit or Close, duplicates patients, and can run "complete" after a failed confirm. Fixed sleeps race real requests | H | H | R1 | CH-06.T1–T4 (tour engine v2, per-session tour visits); CH-08 e2e for both tours | Duplicate "Ramesh Kumar" rows; the amoxicillin red flag missing | Reset demo data before going on stage; never reload with `tour=1` |
| RISK-07 | Scope: CH-02 + CH-03 + CH-06 + fixes in 3 days with 3 people, and nothing is finished well | H | H | R3 | Minimum winning set and cut list ([gap-analysis.md](gap-analysis.md) §4); CH-03 go/no-go on the morning of 10 Dec, 11 Dec 20:00 at the latest; code freeze 12 Dec 22:00 (C14) | Any Must task slips by half a day | Cut in this order: CH-05 → CH-03 → walk-in intake → impact meter |
| RISK-08 | A machine translation changes a number or drug name and a juror calls it unsafe | M | H | R2 | Back-translation with an amber flag (CH-03.R4); "Machine interpretation" label; doctor confirms; read-back of every medicine | Rehearsal shows a changed number | Show the flag as a feature: "this is why the doctor confirms" |
| RISK-09 | Gemini model names are not checked at startup. A wrong or retired model gives a silent fallback to rules | M | M | R2 | CH-01.R3 self-test; `GET /api/demo/status`; pin models in `.env` | Startup log shows `llmReason`; status endpoint goes red | Fallback model list; rules mode |
| RISK-10 | Sarvam latency or an outage on finale day pushes interpreter turns past 4 s | M | M | R2 | Phrase-audio cache and one STT call per chunk (CH-07); warm-up (CH-01.R5) | p50 > 4 s in `/api/demo/status` | Scripted interpreter turns; press **L** only when the network is good |
| RISK-11 | Privacy holes on the public link: the share response exposes `visitId`, and `GET /api/visits/:id` returns the full record without auth | H | M | R2 | CH-04.T6 (share by code only, no internal IDs) and T8 (body limits, same-origin checks); demo data is synthetic | A juror opens dev tools | Say "synthetic demo data; in a hospital it runs inside their network", then show the fix |
| RISK-12 | The jury questions unit economics: the deck's ₹999 per doctor per month is below our AI cost at volume | M | M | R3 | [unit-economics.md](../product/unit-economics.md): ₹7 → ₹3.5 → < ₹1 per consult; price ₹2,999; live cost meter (CH-07) | — | Show the cost curve slide |
| RISK-13 | No real-user evidence: "Show me users" has no answer | H | H | R3 | [field-validation.md](../product/field-validation.md): 5 elders, 2 doctors, 1 pharmacist, 10–12 Dec | No sessions booked by 10 Dec noon | Honest pilot plan + rehearsal data |
| RISK-14 | Clinical and regulatory challenge ("Is this a medical device? Who is liable?") | M | M | R3 | Never-suggests rule enforced in code; Q&A prep; no legal conclusions | — | "Documentation tool; the doctor authors and confirms; we will take regulatory advice before pilots" |
| RISK-15 | Wispr leadership sees Flow as decorative: the "Wispr dictations" stat is computed but never shown, and there is no Flow chip on items | M | M | R1 | Show the stat and chip; show Flow live once; keep "built by voice" evidence | — | Live Flow dictation into the Plan box |
| RISK-16 | The stage laptop is silent: autoplay blocked, no local English voice, missing Indic fonts. Read-back and instructions are not heard | M | H | R1 | Pre-flight checks ([demo-runbook.md](../quality/demo-runbook.md)); "Tap to enable sound" on `NotAllowedError` (was CH-06.T8, dropped with CH-06: A9) | Read-back toast appears with no sound | Speakers test at T-2 h; read from the screen |
| RISK-17 | The "live reveal with Wispr leadership" adds a constraint on the day (a new requirement or theme twist) | M | M | R3 | Feature flags; small modules; keep R2 free from 14:00 on finale day | Announcement at check-in | Spec it in 15 minutes with the templates; cut a Should item |
| RISK-18 | Judges question authorship: the history shows 5 commits, and the first adds ~18K lines at once | L | M | R3 | From now on small commits with spec IDs; README "How we used AI" (specs + coding agents + Wispr Flow) | — | Walk through `specs/` and the commit log |
| RISK-19 | A team member is unavailable or late on the day (travel and stay are not provided) | L | H | R3 | Cross-train: everyone can run the knee journey; the runbook is printed; both laptops are ready | — | Two-person pitch version |
| RISK-20 | Confidential pitch notes are pushed to the public repo | L | M | R3 | `specs/_internal/` is git-ignored; share privately | `git status` shows `_internal` | Delete and force-rotate any secret inside (there should be none) |
| RISK-21 | **Shared live link** (BUG-064): several judges use the public link at once. "Start judge tour" deletes the shared token-14 visit, which may be another judge's consult, and "Reset demo" wipes everyone's data | H | H | R2 | The tour is removed and no page has a reset button (A9, CH-17); a hosted reset needs the admin code (CH-01.T10). **Run the stage demo on its own instance** (local Docker or a second deployment), never the link judges use | 404 "Visit not found" in the logs; the queue empties mid-session | Stage laptop on its own instance; reset the public link with the admin code between judging slots |
| RISK-22 | **TTS language parameter** (BUG-065, suspected): `server/speech.ts` sends `target_language_code`; the provider's current reference lists `language_code`. If it is rejected, every cloud TTS call fails, consent and instructions fall back to the browser voice, and most laptops have no Tamil or Hindi voice | M | H | R2 | CH-01.T0 check B1 **today** with the team's own key (never the committed one); send both names during the transition; speech probe at startup (CH-01.T3); pin model and voice (CH-07.T7) | `/api/speech/speak` returns 500 `speech_failed` with `upstream: 400` | Show the patient text on screen |
| RISK-23 | **Pitch claim vs code** (BUG-066): "anything not said is dropped" is untrue for Indian-language quotes, because the grounding tokenizer strips combining marks. A technical juror testing a Hindi conversation could see an invented symptom kept | M | H | R2 (fix), R3 (wording) | CH-04.T2 on day 1, with the BUG-066 probes as tests; until it is merged, the pitch and the jury Q&A notes use the caveated wording | T2 not merged by 11 Dec 12:00 | Say "every item carries the words it came from, and the doctor sees and confirms them", not "dropped" |
| RISK-24 | **Allergy miss on stage** (BUG-068): a juror says "Penicillin V" or "Cloxacillin" for the penicillin-allergic patient. Drugs outside the formulary get no allergy check, and no red flag appears | M | H | R2 | CH-04.T3 class map + "mentioned today"; the safety probe (CH-04.T14, `scripts/safety-probe.ts`) checks it on the live link | Probe check 1 fails | "Not in our list" still blocks confirm; explain that an unknown drug can't be signed without a check |
| RISK-25 | **No Railway volume** (BUG-093, suspected): every redeploy wipes the database and re-seeds, losing the judges' sessions and any rehearsal data | M | M | R2 | CH-01.T0 check B3: mount a volume at `/data` and test that data survives a redeploy | Data gone after a deploy | Freeze deploys after the code freeze; reset and seed on the show morning anyway |

## Review log

| Date | Change |
|---|---|
| 2026-12-09 | Created from discovery |
| 2026-12-09 | Added RISK-21 to RISK-25 from the server audit (shared live link, TTS parameter, Indic grounding vs the pitch claim, allergy outside the formulary, Railway volume). Corrected change references: the tour engine is CH-06, the autoplay fix is CH-06.T8 |
| 2026-12-11 | The judge tour and the reset button are removed and CH-06 is dropped (A9, CH-17.T2). RISK-06 closed; RISK-01, -04, -15, -16, -19, -21 and -22 no longer lean on the tour or CH-06 |
