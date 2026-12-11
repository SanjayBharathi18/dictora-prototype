---
title: Constitution
purpose: The non-negotiable principles every change must satisfy. Requirements that conflict with these are rewritten, not merged.
read-when: Writing or reviewing any requirement, design or PR.
owns: principles C1–C21 and the gate checklist
---

# Constitution

These principles combine three sources:

- the product's safety rules ([AGENTS.md](../AGENTS.md) hard rules, [docs/concept.md](../docs/concept.md) §5)
- the hackathon's hard gate (Round 2 build rules, assumed to carry into the finale; see [docs/brief.md](../docs/brief.md))
- what we learned about live demos
- the patient-first platform decisions of 10 Dec 2026 ([product/platform.md](product/platform.md), section E)

Each principle is testable.

## A. Clinical safety (from AGENTS.md; never relax)

| ID | Principle | Test |
|---|---|---|
| **C1** | **The doctor is the author.** Dictora records, translates and formats what was said. It never suggests a diagnosis, medicine, dose, test or treatment. Every structured item carries `sourceText`; ungrounded items are dropped. It applies on every surface: P4 shows only the open loops earlier visits left, never the AI's own clinical ideas; P5 matches only within the doctor's chosen procedure and never shows medicines; P1 offers no substitutes; reminders are doctor-ordered only. | Grounding guard unit tests; prompt review; no "suggest" code path |
| **C2** | **Nothing is final until the doctor confirms.** AI-filled values are drafts (violet marker) until confirm. | Confirm gate API test (422 on unresolved items) |
| **C3** | **Every medicine is read back** and gets a "yes", or is explicitly accepted ("as directed"). | Read-back test; confirm blocks `readback_pending` |
| **C4** | **Consent before recording.** No microphone capture of a patient (consult or intake) before consent is captured and logged. | Consent audit event exists before the first transcript segment |
| **C5** | **The patient hears it in their language, faithfully.** Patient-facing text (consent, intake questions, instructions, interpreter output) is in the patient's language. Medicine names and numbers must survive translation: the faithfulness check, or a back-translation shown to the doctor. | Faithfulness unit tests; interpreter back-translation visible |
| **C6** | **Banner on every clinical screen and printout:** "Doctor-verified record. AI-assisted transcription." Machine interpretation is labelled as such. | Visual check in the knee journey ([quality/knee-journey-runbook.md](quality/knee-journey-runbook.md)) |

## B. The hackathon gate (the build is not judged if these fail)

| ID | Principle | Test |
|---|---|---|
| **C7** | **One command, zero keys.** `docker compose up --build` on a clean machine shows the app on `http://localhost:8080` with **no `.env` and no keys**. Missing keys degrade to rules / browser mic, with honest badges. Never a crash or a blank page. | Clean-clone smoke test (see [quality/test-strategy.md](quality/test-strategy.md) §4) |
| **C8** | **No secrets in git.** No API key in the repo, its history, the browser bundle or logs. The Round 2 committed speech key is rotated and removed (CH-01). | `git grep` secret scan in CI or pre-push; bundle grep |
| **C9** | **Public, honest, ours.** The repo is public. Commits are small and carry a spec ID. Third-party code is credited. We never present scripted or rules output as live AI. Demo data is always labelled as demo: pharmacy stock, cover data for fictional hospitals, synthetic patients, the on-screen OTP, ABHA records, and the fictional hospitals and doctors themselves. | Badge logic test; README "How we used AI"; demo badge on every demo-data view |

## C. Voice-first product quality

| ID | Principle | Test |
|---|---|---|
| **C10** | **Voice is the main path; a fallback always exists.** The main task of every screen can be finished by speaking. A big button or a text box always works too (including Wispr Flow dictation into every text field). | Each requirement lists its voice path and its fallback |
| **C11** | **Every voice step has visible states:** idle, listening, processing, heard (show the words), unclear (ask again), blocked (no mic), offline or slow (keep going, sync later). No silent failures. | State checklist in each design.md |
| **C12** | **Latency budgets are part of the spec.** Each voice interaction states a target, and the design states how it stays within it, or what the user sees while waiting. Defaults: short answer ≤ 2 s; structure a stage ≤ 4 s; interpreter turn ≤ 4 s. | Logged `ms` per call; demo runbook timing check |

## D. Engineering

| ID | Principle | Test |
|---|---|---|
| **C13** | **Follow the house style** in [AGENTS.md](../AGENTS.md) §Code rules: no UI framework, factories over classes, zod at every boundary, pure parsers with tests, timeouts on every outbound call, CSS tokens only, one JSON log line per request. | `npm run check`, `npm run lint`, `npm run knip`, `npm test`, `npm run format:check` (CI runs them on every push) |
| **C14** | **The demo path is sacred.** Before any merge to `main`, the knee journey runs end to end (`server/journey.test.ts`) and the zero-key Docker start works. After the **code freeze** (12 Dec, 22:00 IST, unless the organizers' rules say otherwise) only fixes from the demo runbook go in. | [quality/demo-runbook.md](quality/demo-runbook.md) pre-flight |

## E. The patient platform (from 10 Dec 2026; never relax)

| ID | Principle | Test |
|---|---|---|
| **C15** | **Every answer has a source.** Anything the patient side says comes from her record (a doctor-confirmed note or a visit transcript), her doctor's own reply, a fixed reviewed phrase, or, for general education only and after she opts in, a trusted public source (WHO, MoHFW, ICMR, NHS, MedlinePlus). Each answer names its source. Uploads and her own recordings are quoted only with "not checked by a doctor". Claims, drug names and numbers that aren't in a cited source are dropped. | Answer-verifier unit tests; every stored assistant message has sources or is a fixed phrase |
| **C16** | **Treatment questions go to the doctor.** Questions about starting, stopping, skipping, changing or combining treatment, and new symptoms, are forwarded to her doctor. The assistant never answers them, from AI or the internet; it may quote what her record already says. | Intent fixtures in 7 languages, including romanised |
| **C17** | **Emergencies are rules-first.** Emergency phrases in every supported language, in native script and romanised, get one fixed reply in her language ("go to the nearest hospital now or call 108") and an alert to her doctors, before any AI runs. | Emergency phrase fixtures; alert audit event |
| **C18** | **The patient controls sharing.** Another doctor sees her record only after she approves that doctor, in her language. Access lasts 24 hours, she can revoke it, every view is logged for her to see, and hidden visits stay hidden (the doctor sees that some are hidden). Family see her profile only by her invitation, and she can remove them. | Share API tests: 403 before approval, after revoke, after expiry; hidden items excluded |
| **C19** | **Provenance is always visible.** Every item in her record shows where it came from: doctor-confirmed, visit transcript, AI summary of her recording, read by AI from an upload, ABHA (demo), guest doctor note. Nothing AI-read or patient-recorded ever looks doctor-confirmed. | Label unit tests; visual check |
| **C20** | **Others' cases only de-identified and consented.** P5 shows a past patient's case only if they opted in and the case passes every rule in [product/p5-privacy-law.md](product/p5-privacy-law.md) (masking, k ≥ 5, exclusions). Medicines are never shown. | Masking and k-check unit tests |
| **C21** | **Cover answers are indicative, sourced and handed over.** P3 never says "you are covered" or "you are not covered". Each fact shows its date and source tag, and every answer ends "Indicative only; the scheme decides" and names a desk. Nothing tagged [UNVERIFIED] is shown as a fact. | P3 answer snapshot tests |

## Gate checklist (copy into every PR description)

```
- [ ] Satisfies requirement IDs: …
- [ ] C1–C6 and C15–C21 safety unchanged or strengthened (explain if touched)
- [ ] Works with zero keys (C7) and with keys
- [ ] No secrets added (C8)
- [ ] Voice path + fallback + all visible states (C10, C11)
- [ ] Latency within budget or loading state shown (C12)
- [ ] npm run check · lint · knip · test · format:check · secrets:check · build pass (CI)
- [ ] The knee journey runs end to end: `server/journey.test.ts` (C14), and `npm run test:e2e` passes
- [ ] Owning docs/ file updated
```
