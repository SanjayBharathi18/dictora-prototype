---
title: Gap analysis
purpose: Each finale capability against what exists today, the shared prerequisites, and whether the planned scope fits the time we have.
read-when: Planning the next day's work; deciding what to cut.
owns: capability gap matrix, shared prerequisites, capacity vs scope, minimum winning set
---

# Gap analysis, 9 Dec 2026

> **Since 11 Dec** CH-06 (the stage demo and its tour engine) is dropped with the judge tour (A9). The rows and
> plans below that rely on the tour or CH-06 are void.

Inputs:
- [current-state.md](current-state.md) (what exists)
- [finale-prd.md](../product/finale-prd.md) (what we want)
- the task estimates in each change's `tasks.md`

## 1. Capability gaps

Effort: **S** < 4 h · **M** 4–12 h · **L** > 12 h (person-hours with an AI coding agent).

| # | Finale capability | Today | Gap | Change | Effort | Demo value |
|---|---|---|---|---|---|---|
| 1 | Live AI on the public link | Rules mode; no host key | Set the key; model self-test; an honest runtime badge | CH-01 | S | High: judges open the link |
| 2 | Key hygiene | Speech key committed in a public repo | Rotate, remove, scan, push protection | CH-01 | S | Required (security) |
| 3 | Abuse protection for the public link | Per-IP limits keyed on a spoofable header; no budgets | Real client IP; daily budgets; honest fallback | CH-01 | M | Medium (protects credits on finale day) |
| 4 | **Voice intake on the patient's phone** | Nothing (docs and prompt only) | DB columns, capability codes, 6 routes, intake stage, a new page, queue and consult UI | CH-02 | **L** | **Very high: the new story's opening** |
| 5 | **Interpreter (push-to-talk)** | Ambient capture only; speech routes exist | Streaming interpret route, term guard, push-to-talk UI, voice arbiter | CH-03 | **L** | High, but the riskiest live (latency, noise) |
| 6 | Stage-proof judge tour | 9-step Hindi tour with fixed sleeps; restarts and duplicates | Beat engine, script-key fixtures, `/demo/tour` returning IDs, inert page | CH-06.R9 | M | **Critical: the fallback for everything** |
| 7 | Tour v2 "Lakshmi's visit" (Tamil) | Lakshmi exists in the seed; no Tamil script | Story data + native review, tour audio clips, 16 beats | CH-06 | L | Very high |
| 8 | Presenter mode + captions | "Large text" toggle only | Tokens, layout at 1280×720, caption bar, raw-hex clean-up | CH-06 | M | High: the jury reads the projector |
| 9 | Impact meter | Queue stats (minutes saved, AI-edit rate); Wispr stat hidden | Per-visit impact route + tiles; show the Wispr stat | CH-06.T12 | S | Medium-high: the closing number |
| 10 | Cost per consult, visible | Token counts in logs only | Usage ledger, price table, usage route | CH-07 T1–T2 | M | Medium: answers the investor question with data |
| 11 | Cheaper, faster speech | 2 STT calls per chunk; no cache | Phrase cache; one STT call + LLM English | CH-07 T3–T5 | M | Low on stage, high in Q&A |
| 12 | Safety gates hold under stress | Core gates work for English and formulary drugs. Grounding is broken for Indic scripts; drugs outside the formulary are never allergy-checked | Server-side consent, "ji nahi", skip-read-back, delete-last section, stray answers, unknown drug → advice, Indic grounding, allergy check outside the formulary, overrides keyed by value | CH-04 (T1–T4, T7) | M | **High: a juror can break these live, and "anything not said is dropped" is untrue for Indian-language quotes until T2 lands** |
| 13 | Rules parser for Hinglish Rx | English and some Hindi | "subah / shaam / roz / dopahar / hafte", "din mein", "four times", short brands (O2, pan) | CH-04.T5 | S | Medium-high: Rules mode is what a judge sees on a zero-key `docker compose up` |
| 14 | Privacy and live-link hardening | `visitId` leak; bodies read without limits; cross-site POSTs accepted; no staff auth | Share by code only; body limits; same-origin checks; CSP. Staff auth is post-finale | CH-04.T6, T8 | S | Medium (privacy questions; protects the live link) |
| 15 | Data integrity | Overwrites, silent saves, 409 overwrite, one bad note breaks shared pages, stats cover all days | Serialise, tolerant reads, today's stats (Must); merge on 409, unsaved badge (Should) | CH-04.T9, T10 (+ T16) | M | Medium (needed before more writers arrive) |
| 16 | Regression safety | No e2e, no CI | Playwright harness + tour specs | CH-08 | M | Indirect: protects the demo during the last 48 h |
| 17 | Real-user evidence | None recorded | Field sessions (5 elders, 2 doctors, 1 pharmacist) | [field-validation.md](../product/field-validation.md) | M (non-code) | **Very high** (the organisers' own method, step 4) |
| 18 | Voice edits | Prompt only | Grammar, route, diff UI | CH-05 | M | Low (nice-to-have) |
| 19 | Maintainability | 1,574-line `consult/main.ts` | Split into modules | CH-17 | L | **Done** (CH-17): the page is wiring only, guarded by `e2e/consult.spec.ts` |
| 20 | Several judges on the live link at once | "Start judge tour" deleted the shared token-14 visit; "Reset demo" wiped everyone's data (BUG-064) | Reset only with the admin code on hosted deployments | CH-01.T10; the tour and the Reset button are gone (CH-17, A9) | S | **Closed**: no page can reset or rewrite the shared data |

## 2. Shared prerequisites (fix once, used by several changes)

| Prerequisite | Bugs fixed | Needed by | Where it is scheduled |
|---|---|---|---|
| Cancellable recorder start + typed outcome + `isSecureContext` | BUG-016, BUG-046 | CH-02 page, CH-03 push-to-talk, the consult mic | **CH-02.T5** (do it first) |
| TTS stop token across sentences | BUG-031 | CH-03 (C11), read-back, intake | CH-03.T4, or CH-04.T17 if CH-03 is cut |
| Yes/no parser ("ji nahi") | BUG-029 | Consent, read-back, intake read-back | CH-04.T1 (day 1) |
| Patient language not overwritten on open | BUG-043 | CH-02 preselect, CH-06 Tamil story | CH-04.T7 (day 1) |
| Server consent gate | BUG-003 | CH-03 interpret route (must call `assertCaptureAllowed`), CH-06 tours (must post consent before any `qa` call) | CH-04.T4 (day 1) |
| Allergy matcher outside the formulary + "mentioned today" | BUG-068, BUG-069 | CH-02 intake allergies, the Lakshmi story, juror probes | CH-04.T3 (day 1) |
| Indic-safe grounding (`shared/clinical/verify.ts`) | BUG-066, BUG-067 | CH-02 intake stage, CH-03 turns, the pitch claim | CH-04.T2 (day 1) |
| Tolerant note reads (`safeParse` per row) | BUG-100 | Any schema change in CH-02, CH-03, CH-06 | CH-04.T9, **before** those migrations |
| Serialised structure calls | BUG-020 | CH-02 draft merge, CH-03 turns, CH-05 edits | CH-04.T10 (Must) |
| Merge on 409 | BUG-024 | Only if two tabs or devices write the same note | CH-04.T16 (Should) |
| Segments with English + rehydration | BUG-022 | CH-03 turns, presenter captions after a reload | CH-03.T3 |
| Script-key fixtures | BUG-014, BUG-039 | CH-06 both tours, CH-02 scripted intake | CH-06.T2 |
| Migration ordering | — | CH-01 (`usage_day`), CH-02 (intake), CH-03 (segment English), CH-06 (`demo_tag`), CH-07 (usage, cache). CH-04 adds none | Append at merge time; never edit a merged migration |

## 3. Does the scope fit? (capacity vs estimates)

Estimates come from the `tasks.md` files. CH-04 grew from ≈ 18 h to ≈ 35 h after the server audit added BUG-064…BUG-101. Its Must part is ≈ 23.5 h (Tier 1 + Tier 2).

| Change | Priority | Estimate (h) | Of which Should / optional |
|---|---|---|---|
| CH-01 | Must | 17 | — |
| CH-02 | Must | 31.5 | T11 walk-in 2 |
| CH-04 | Must (Tier 1 + 2) | ≈ 35 | Should T15–T18 ≈ 11 |
| CH-06 | Must | 39.5 | T11 handover 1.5 (needs CH-03) |
| CH-03 | Should | 22.5 | T8 2 |
| CH-07 | Should | 15.5 | — |
| CH-08 | Should | 10 | T9 CI 1 |
| CH-05 | Could | 12.5 | all |
| **Musts total** | | **≈ 123** (≈ 108 without the optional parts) | |
| **Everything** | | **≈ 184** | |

**Capacity:** 3 people from 9 Dec afternoon to the freeze at 22:00 on 12 Dec ≈ 3 × 40 h = 120 h raw.

R3 also owns field sessions, the pitch, the deck and rehearsals (≈ 25 h). Integration, bugs and sleep debt take about 20%. That leaves **≈ 75–80 h of build time**.

**Conclusion:**
- The Musts (~108 h even without their optional parts) **do not fit**.
- Everything (~184 h) is well over twice the capacity.
- We must ship a **minimum winning set** and treat the rest as stretch.

## 4. Recommended minimum winning set (≈ 96 h raw, ≈ 82 h with agents)

Ordered. A later line is only started when the earlier lines are done or staffed.

| Order | What | Tasks | h | Owner |
|---|---|---|---|---|
| 1 | Keys + Live AI (today), with the runtime checks (TTS parameter, Gemini request shape, volume, proxy header) | CH-01.T0, T1, T2 | 3 | R2 |
| 2 | Day-1 safety and trust fixes | CH-04 Tier 1: T1–T7. Covers yes/no, skip read-back, empty note, Indic grounding + Rx value checks, allergy outside the formulary + overrides by value, server consent gate, Hinglish parser, share by code, consent/read-back/delete-last/language in the client | 13.5 | R2 (T1–T4, T6; T1–T3 with a coding agent) + R3 (T5 with a coding agent, R2 reviews) + R1 (T7) |
| 3 | Stage-proof tour engine + Hindi port, with per-session tour visits (BUG-064) | CH-06.T1–T4 | 13 | R1 |
| 4 | Model self-test, real IP, budgets, reset guard, model pins | CH-01.T3–T5, T8, T9, **T10**; CH-07.T7 | 11 | R2 |
| 5 | Live-link hardening + server data integrity | CH-04.T8, T9 (T9 before line 6's migration) | 3.25 | R2 |
| 6 | Intake, server side | CH-02.T1–T3 | 9 | R2 |
| 7 | Intake strings (ta, hi, en reviewed) + Lakshmi story data | CH-02.T4, CH-06.T7 | 5 | R3 + native speakers |
| 8 | Recorder refactor + intake page | CH-02.T5, T6 | 8.5 | R1 |
| 9 | Serialised structure calls + read-only locked note; timeouts + verified stamp | CH-04.T10, T11 (T10 before line 10) | 3.25 | R1 |
| 10 | Queue + consult intake UI | CH-02.T8, T9 | 5 | R1 (or R2 after line 6) |
| 11 | Tamil tour beats + audio clips + intake beat | CH-06.T8, T9, T10, CH-02.T10 | 11.5 | R1 + R2 |
| 12 | Presenter mode + captions | CH-06.T5 | 4 | R2 (CSS-heavy; pair with an agent) |
| 13 | Juror probe + docs pass (trimmed to the API table and voice flows) | CH-04.T14, T13 | 1.5 | R3 |
| 14 | Rehearse, cut, docs | CH-06.T13, CH-02.T12 | 4.5 | R3 |
| | **Total** | | **≈ 96** (≈ 82 with agent speed-ups on lines 2, 3, 8 and 11) | |

**Still ≈ 2–7 h over.** Check at 12:00 on 11 Dec. If we're behind, cut in this order:
1. Line 10 down to a read-only intake card in the consult (≈ −2 h).
2. Line 12 down to captions only (≈ −2 h).
3. Line 13 down to the API table only (≈ −0.75 h).

Never cut lines 1–3.

**What changed from the first version of this plan:**
- CH-04 Tier 1 grew from ≈ 9 h to ≈ 13.5 h: Indic grounding, allergy outside the formulary and share by code are new.
- The reset guard (CH-01.T10) and model pins (CH-07.T7) were pulled forward.
- CH-04.T8–T11 were added because CH-02 and CH-03 depend on them.
- The e2e harness (CH-08) landed with CH-16 and CH-17: Playwright (`npm run test:e2e`) and the knee-journey API test, run in CI. With the safety probe (`npm run probe:safety`) they are the regression check.

**Stretch, in this order, only if lines 1–14 are green by 11 Dec 18:00:**
1. CH-08.T1, T2, T4 (e2e harness + Hindi tour spec): protects the tour in the last 48 h
2. CH-06.T12 impact meter
3. CH-07.T1–T2 cost ledger (feeds the meter)
4. CH-04.T12 noise floor. Pull it into the set if the pitch uses live voice in the hall.
5. CH-01.T6, T7
6. CH-06.T6 hotkeys
7. CH-02.T7 fallbacks
8. CH-04.T15–T18 (Should batch)
9. CH-03 (only if a go is still possible)
10. CH-07.T3–T5
11. CH-08 rest
12. CH-05

**Interpreter (CH-03):** under this plan it will most likely be a **no-go** for live use. The Tamil tour still shows scripted interpreter turns (CH-06.R3.1), which keeps the story intact. Decide early: if two people can't start CH-03 by the morning of 10 Dec, record the no-go then rather than at 20:00 on 11 Dec. With a no-go, BUG-031 (stop all speech) moves to CH-04.T17.

## 5. If pre-finale coding is not allowed (Plan B)

If the organisers say finale code must be written on 13 Dec, we have about 9 h on site × 3 people ≈ 27 h:
1. The manual configuration (keys, Live AI, reset admin code as a host variable) still applies, since it is not code.
2. CH-06.T1–T4 (tour engine, 13 h) + CH-04.T1–T4 (≈ 7.5 h; T1–T3 are pure shared code with test lists) + CH-06.T5 presenter (4 h).
3. Demo the new story (intake + interpreter) as **specs + clickable design**. Spend the pitch time on the safety gates and the evidence.

## 6. What not to do before the finale

- Don't split `consult/main.ts` (C14). Use the minimal voice arbiter in CH-03.T4 only if CH-03 is a go.
- Don't do the server audit's structural refactors before the finale: R1 stage registry, R2 provenance vs mode, R6 migration v2, R7 speech client v2. CH-04 takes only R3 (`shared/clinical/verify.ts`) and a small allergy module; CH-01 takes R4 (`server/guard.ts`); CH-02 takes R5 (`server/codes.ts`). List the rest as post-finale debt in the [roadmap](../product/roadmap.md).
- Don't add staff authentication or multi-tenant features. Name them in the roadmap.
- Don't change the AI model family or the speech provider.
- Don't redesign the visual language. Presenter mode is overrides only.
