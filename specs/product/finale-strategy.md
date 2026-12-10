---
title: Finale strategy
purpose: How Dictora wins the 13 Dec finale. Where we stand, the sharpened thesis, the hero story, what we add, differentiation, evidence and business fixes.
read-when: Before choosing what to build, cut or say on stage. Every change in specs/changes/ must serve a section here.
owns: finale thesis, hero story, differentiation, evidence plan
---

# Finale strategy

> **Thesis:** Dictora is the voice layer for the whole OPD visit **in the patient's own language**: intake, consultation and instructions. The doctor talks, Dictora writes, and the patient understands every step, not just the slip at the end.

## 1. Where we stand (honest, verified 9 Dec)

What the finale rewards comes from the organizers' Round 2 brief and rubrics; see [docs/brief.md](../../docs/brief.md):

- a real, frequent problem
- voice that makes it meaningfully better
- a working product
- real users finishing the task unaided
- a deck that covers problem, users, dependencies and risks, and launch

| What judges reward | Dictora today | Gap to close |
|---|---|---|
| Voice is the main path | Strong: consent, conversation, dictation, read-back and commands are all voice | The **patient** only speaks in the consult. Intake and two-way talk are missing |
| Theme fit (Healthcare: "symptom intake in regional languages") | Partial: we transcribe the patient's language in the consult | **The organizers' own example (intake) is not built** → CH-02 |
| Works end to end | Strong: judge tour, Docker, zero-key mode, 5 surfaces | The **live link runs in Rules mode** (no Gemini key on Railway); the speech key is public and can be drained → CH-01 |
| Real users | No evidence in the repo | Field sessions before 13 Dec (§6) |
| Safety and trust | Strong: grounding, read-back, LASA, allergy, confirm gate, consent | Consent enforced only in the browser; the share link leaks the visit id → CH-04 |
| Business (deck) | Data-rich, but spread over four customers and two consult-time stories | One beachhead, one consult-time story, unit economics that hold up → §7 |
| Differentiation | No competition slide | §5 |

**Bottom line:** the build is far ahead of a typical finalist. We lose only through
(a) a narrative that sounds like "another AI scribe",
(b) a demo that breaks on stage, or
(c) a business slide that falls apart under one investor question.
All three can be fixed by 13 Dec.

## 2. The sharpened story

### 2.1 From "scribe" to "the visit, in your language"

"AI scribe that saves doctor time" is one of the most crowded AI categories in the world (§5). We keep it as a **benefit**, not as the headline.

The headline is the uniquely Indian, uniquely voice problem: **the doctor and the patient often do not share a language, and the patient often cannot read.** Voice is the only interface that works for both. Every new feature serves that headline:

| Visit moment | Today in an Indian OPD | With Dictora | Change |
|---|---|---|---|
| Waiting (hours) | Patient waits; the doctor starts from zero | Patient answers 5 questions **by voice in Tamil on their own phone**; the doctor opens an English summary | **CH-02** (new) |
| Consultation | A relative or ward boy interprets, or nobody does | **Interpreter mode**: the doctor speaks English/Hindi, the patient hears Tamil; the patient answers in Tamil, the doctor reads English | **CH-03** (new) |
| Notes and Rx | Handwritten while not looking at the patient | Doctor dictates (Wispr Flow or mic); Dictora files the findings, diagnosis, plan and a checked Rx | Built |
| Safety | Misread doses, allergy missed | Allergy red flag, LASA, missing-field amber, spoken read-back, confirm gate | Built |
| Leaving | A slip they cannot read | WhatsApp message + **spoken instructions in Tamil**, replay at home from a QR | Built |
| Handoffs | Pharmacist decodes handwriting; verbal nursing orders get lost | Typed Rx at the pharmacy, task card on the nurse board | Built |

Tagline (unchanged; it now covers the whole visit): **"The doctor talks. Dictora writes. The patient understands."**

### 2.2 The hero: "Lakshmi's visit" (3-minute live demo)

The run sheet lives in [CH-06](../changes/CH-06-stage-demo/requirements.md) and the private pitch notes.

1. **0:00 · Hook.** "Lakshmi is 62. She speaks only Tamil. Her doctor speaks Hindi and English."
2. **0:15 · Intake (live, on a phone).** Lakshmi scans the QR on her token slip and answers in Tamil. *The queue on the big screen shows "Intake ✓" for token 15.* Offer the QR to the judges: "Try it in your language."
3. **0:50 · Doctor opens the visit.** The English intake summary and chief complaint are already there. Allergy "penicillin" is already flagged.
4. **1:05 · Interpreter.** The doctor asks one follow-up in English; the phone speaks Tamil. Lakshmi answers in Tamil; the doctor reads English. *(If CH-03 is cut: the existing ambient conversation capture.)*
5. **1:35 · Dictation.** "BP 140 by 90 … Acute pharyngitis." Then the plan in one breath, dictated with Wispr Flow. Everything is filed.
6. **2:00 · Safety.** "Amoxicillin 500…" gets a **red allergy flag**. "Dictora, delete last." The read-back gets "Yes."
7. **2:30 · Confirm → Lakshmi's phone** plays the instructions **in Tamil**. The pharmacy and nurse boards update.
8. **2:50 · Close.** "Two people who don't share a language. Zero typing. One doctor-verified record. Built by voice."

Fallback for every step: the scripted judge tour (no mic, no network) plays the same story. See [quality/demo-runbook.md](../quality/demo-runbook.md).

## 3. What we add for the finale and why

Priorities and cut lines are in [finale-prd.md](finale-prd.md).

| Change | Why it wins | Risk | Fallback |
|---|---|---|---|
| **CH-01** Demo-ready hosting | Judges and investors try the live link: it must show **Live AI**, not Rules mode. Removes the public-key liability | Low | — |
| **CH-02** Voice intake on the patient's phone | The organizers' own healthcare example. Interactive: judges try it on their phones. Uses waiting time, so consults get shorter | Medium (phone mic on venue Wi-Fi) | Hotspot; scripted intake in the tour |
| **CH-03** Interpreter mode | The emotional peak of the demo: two languages, one conversation. Push-to-talk also fixes speaker labels | Medium-high (latency, hall noise) | Close-talk mics; cut to the tour's scripted interpreter if a turn takes over 5 s in rehearsal |
| **CH-04** Fix batch | Demo-breaking bugs and safety gaps found in discovery | Low | — |
| **CH-06** Stage demo | The tour tells the new story; presenter mode makes it readable from the jury table; a live impact meter shows minutes and rupees | Low | — |
| **CH-07** Speech cost | Turns the unit-economics question into a strength: "₹ per consult" on screen | Low-medium | Show the cost model slide only |
| **CH-05** Voice edit | Nice "wow", but the demo already fixes rows by re-dictation | Medium | Re-dictate (works today) |
| **CH-08** E2E regression | Lets three people change code fast without breaking the tour | Low | Manual tour run before each merge |

## 4. What we will not do before the finale

Focus is a feature:

- **No** new specialties, no ICD coding, no claims packet, no ABHA integration. These stay roadmap slides. The Round 2 deck's "Flow 2/3, Planned" items move to the roadmap.
- **No** WhatsApp Business API or SMS gateway (Meta approval and DLT registration take weeks). `wa.me` plus the take-home voice page is the honest demo.
- **No** accounts or auth beyond capability codes for patient pages. Say "hospital-hosted container; SSO on the roadmap".
- **No** new LLM provider. Gemini plus rules fallback stays.

## 5. Differentiation (prepare for "how is this different from …?")

Verify every competitor claim from the company's own site the day before the finale, and put only verified claims on slides.

| Player | What they are (from their sites) | Our difference |
|---|---|---|
| **Global ambient scribes**: Microsoft Dragon Copilot (Nuance DAX), Abridge, Suki, Nabla, Heidi | Doctor-side documentation, English-first, built for US/UK/AU workflows and EMRs | We serve **both sides of the desk**: the patient speaks and hears their language at intake, during the consult and at home. Built for India's 2–15 minute OPD, `1-0-1` dosing, generics in capitals, token queues and WhatsApp |
| **Augnito** (India; Omni ambient scribe, Spectra dictation) | Claims "37+ languages for conversation capture", 500+ institutions in 25+ countries, EMR/HIS integrations, enterprise hospitals | We are **patient-facing and loop-closing** (intake, interpretation, spoken instructions, pharmacy and nurse handoff). We degrade to zero keys and are a single hospital-hostable container |
| **Eka Care** (India; EkaScribe and a PHR app) | *Verify on eka.care before quoting* (our fetch of their scribe page returned 404 on 9 Dec) | Same: patient-language loop plus safety gates (read-back, allergy, LASA, confirm), "never suggests" by design |
| **Status quo**: pen and paper; a relative interprets | Free, familiar | Zero typing; legible, complete, traceable Rx; the patient understands; nothing changes for the pharmacy (a printed typed Rx needs no software) |

**Defensibility** (when an investor asks):

1. **Workflow ownership:** queue → intake → consult → pharmacy → nurse → patient. Each surface adds a user who pulls the next.
2. **The patient channel:** the replay link and the WhatsApp message carry the hospital's brand and ours. "Made with Dictora" sits on every Rx.
3. **Indic clinical speech data,** with consent and audio never stored: corrections and LASA hits improve the parsers and the formulary.
4. **Cost curve:** an architecture ready for self-hosted Indic models (AI4Bharat) as volume grows (see [unit-economics.md](unit-economics.md)).

## 6. Evidence plan (10–12 Dec): the single biggest credibility boost

The organizers' own method ends with "try it with a few real users; check they can finish the task unaided". Do it, and put the results on one slide. Protocol: [field-validation.md](field-validation.md).

- **Patients (intake):** 5 people aged 50+ who speak Tamil, Kannada or Hindi and read little. Measure: finished unaided (yes/no), time, retries, one quote.
- **Doctors:** 2 doctors (family, college clinic, local GP). Each runs 2 mock consults on Dictora and writes 1 by hand. Measure: time to final Rx, fields complete, "would you use this tomorrow?" (1–5), one quote, a 15-second clip (with consent).
- **Pharmacist:** 1 pharmacist reads 3 Dictora Rx and 3 handwritten ones. Measure: questions they would call the doctor about.

Even "5 of 5 elders finished intake unaided; a GP called it 'faster than my pad'" beats any benchmark slide.

## 7. Business fixes (one investor question each)

| Question they will ask | Round 2 answer | Finale answer |
|---|---|---|
| "Who exactly is the first customer?" | Four customers (doctors, pharmacies, insurers, corporate OPD) | **Private multispecialty hospitals (50–200 beds) in Bengaluru, Chennai and Hyderabad**, where multilingual OPDs are daily reality. Pharmacies and patients are free users who create pull. Insurers are roadmap |
| "How long is a consult?" | 15 min (assumption) on one slide; 2–3 min (studies) in the README | One story per segment: our beachhead (private OPD) is **~8–15 min**; government OPDs (2–3 min) are phase 3. Show the source for each |
| "What does each consult cost you?" | "< ₹2 target" | Real math at today's Sarvam prices: **~₹6 per consult as built, ~₹3 after CH-07, under ₹1 with self-hosted models at scale.** See [unit-economics.md](unit-economics.md) |
| "Why ₹999?" | Per-doctor subscription | ₹999 is **below our AI cost** for a busy doctor (~600 consults a month). Price on value: **~₹2,999 per doctor per month** or a hospital seat licence, still cheaper than a scribe's salary |
| "Why now?" | — | Indic speech models now handle code-mixed speech at usable accuracy and price; 23+ crore ABHA Scan & Share tokens show OPD digitisation is real; WhatsApp is universal; the DPDP Act clarifies consent |
| "Why you?" | — | We shipped a 5-surface working product in 3 days, and then [the finale additions]. Built by voice with Wispr Flow, spec-driven |

## 8. Risks to the win

| Risk | Mitigation | Owner change |
|---|---|---|
| Venue Wi-Fi fails | Own 4G/5G hotspot; scripted tour works offline; pre-cached TTS audio | CH-01, CH-06, runbook |
| Hall noise ruins speech recognition | Close-talk lavalier or headset; push-to-talk; rehearse in a noisy room | CH-03, runbook |
| Speech key drained or revoked (it was public) | Rotate now; env-only; per-IP and global usage caps | CH-01 |
| Gemini model name unavailable | Startup self-test calls each configured model; fall back to a known-good one; badge truth | CH-01 |
| A judge asks about liability | "Never suggests; doctor confirms every line; read-back; audit log; audio never stored." Show the confirm gate live | — |
| The organizers forbid pre-finale coding | Specs are ready; the build order works for a single 12-hour day (see [finale-prd.md](finale-prd.md) §5, Plan B) | — |
| A "live reveal" changes the brief on the day | Spec workflow: write one `requirements.md` in 20 minutes, cut scope from the bottom of the PRD | — |
