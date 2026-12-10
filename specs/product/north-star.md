---
title: North star
purpose: What Dictora is, from first principles. The problem, the one insight, the product loop, the principles it adds, what we cut, the hero story and the downstream spec plan. Written to be argued with, then signed off.
read-when: Before any product, spec, demo or pitch decision. Every new change folder must serve a section here.
owns: product thesis, core insight, the care loop, proposed principles C15–C18, scope in/out, hero story, evidence plan, downstream spec plan
status: Superseded (10 Dec 2026) by platform.md and ADR-007. Its care thread was folded into P2 (decision A6); its C15–C18 became C15–C17 in the constitution. Kept for its research and reasoning.
---

> **Under revision (10 Dec 2026).** Read [platform-discovery.md](platform-discovery.md) first. Which parts of this
> file survive is question A6 there.

# North star: a prescription you can talk to

> **Thesis.** Dictora is a voice line between a patient and their doctor that speaks both their languages.
> The doctor speaks the prescription once, in English. From then on the prescription talks to the patient in
> Tamil (or Hindi, Kannada…). It explains each medicine, checks in at dose times, takes the patient's
> questions and brings back the doctor's spoken answers. Before the next visit, it tells the doctor what
> happened. **The doctor stays the author of every medical word, even after the patient has gone home.**

## 0. The short version

1. **"AI scribe for doctors" won't win.** It is the most crowded idea in health AI (§6), and an Indian OPD
   doctor writes a prescription by hand in under a minute. They don't feel enough pain to switch or pay.
2. **The real pain is the patient's, and it starts when they leave the room.** The consult lasts minutes.
   The treatment lasts days or years, at home. The only guide is a slip in English that the patient often
   can't read, and there's nobody to ask.
3. **For that patient, voice is the only interface that works.** It isn't a faster way to type. For someone
   who can't read the language, or can't read at all, it's the only way in.
4. **So the scribe becomes the input, not the product.** The doctor's spoken, checked and confirmed
   prescription becomes the source of truth. Everything the patient hears afterwards comes from it, or from
   the doctor's own replies.
5. **The demo stops being a feature tour.** It becomes one patient's week in three minutes, with two
   languages on screen and a phone that rings.

## 1. First principles: who hurts, how often, and where voice is the only answer

An OPD visit touches five people. For each pain we ask how bad it is, how often it happens, whether voice is
the only workable interface or just a nicer one, and who already serves it.

| Who | Pain | How bad | How often | Voice is… | Served today? |
|---|---|---|---|---|---|
| Doctor | Writing notes and the Rx | Low to medium in India: handwriting is fast, and no billing forces long notes | Every consult | Nicer (hands busy; won't type) | **Crowded**: global and Indian scribes |
| Hospital | No digital record (NABH, ABDM, claims) because doctors won't type | Medium to high | Every consult | Nicer | Crowded: the same scribes, HIS vendors |
| **Patient** | **Leaves without understanding the medicines**: a rushed consult, an English slip, often not their language, often can't read | **High** (wrong dose, stopped early, never returns) | Every consult, then **every day of treatment** | **The only option** | Barely: text reminders in English apps |
| **Patient** | **Nobody to ask after leaving**: side effects, "can I stop?", "with milk?" | High | Several times per treatment | **The only option** | No: the doctor's personal WhatsApp at best |
| Doctor | Patient questions arrive on personal WhatsApp, unstructured, in other languages | Medium | Daily | Nicer (reply by voice) | No |
| Doctor | Each follow-up starts from zero: did they take it? what happened? | Medium | Every follow-up | Neutral | Partly (EMR history, if any) |
| Hospital | Patients don't come back for follow-up, or go elsewhere | High (outcomes and revenue) | Ongoing | Nicer (outbound voice) | Partly: SMS appointment reminders |
| Pharmacist | Illegible Rx; no time to counsel | Medium | Many times a day | Neutral | Partly (typed Rx) |
| Family | A parent in another city can't tell what the doctor said or whether they're taking it | High (emotional) | Daily | Nicer | No, not in Indian languages |

**The white space** is where three things meet: the pain is high, voice is the only workable interface, and
nobody serves it. That is **the patient after the visit**, and its mirror: **the doctor who never learns what
happened.**

## 2. Is today's idea sustainable? An honest verdict

### 2.1 "A voice scribe for OPD doctors" (Round 2)

| Test | Verdict |
|---|---|
| Real, frequent pain? | Frequent, yes. Painful for the Indian OPD doctor, mostly not. The pain sits with the hospital (no digital record), a buyer the incumbents already sell to |
| Is voice meaningfully better? | Yes, for the doctor: hands busy, won't type |
| Original? | No. The big players all sell one (§6.1). In Nov 2026 the National Health Authority picked Eka Care as the tech partner for its public-sector voice scribe, so that market is being settled without us. Other finalists are likely to show one too |
| Defensible? | Weak. Scribe quality converges as speech models get cheaper, and the same Indic models are open to everyone |
| **Verdict** | **Keep it as the way the doctor's words get in. Don't lead with it.** |

### 2.2 "The visit, in your language" (the current finale plan: intake + interpreter + scribe + instructions)

| Test | Verdict |
|---|---|
| Framing | Better: it notices the patient. But value still **ends at the door** |
| Intake | It's the organisers' own example. Good theme fit, low originality: expect several teams to build it |
| Live interpreter | The riskiest thing we could put on stage (latency, hall noise), and it invites "why not Google Translate?" |
| Capacity | The Musts were ≈ 108 h against ≈ 75–80 h available ([gap-analysis.md](../discovery/gap-analysis.md) §3) |
| **Verdict** | **Right instinct (the patient's language), wrong moment (inside the visit). Move the centre of gravity to after the visit.** |

## 3. The insight

Three sentences we can say on stage, each with its evidence. The fact sheet with sources is §3.1.

1. **"In India, the prescription is written for the pharmacist, not for the patient."**
   It's in English, with Latin abbreviations, often handwritten. Only about 1 in 10 Indians speaks English.
2. **"The consult lasts three minutes. The treatment lasts three weeks, or thirty years."**
   Most of care happens at home, unsupervised, and that's where it fails.
3. **"After the visit, the patient's only line to the doctor is the doctor's personal WhatsApp."**
   That line is unstructured, often in a language the doctor doesn't read, and it doesn't scale.

### 3.1 Fact sheet

Every row needs its source before it goes on a slide. Rows marked *team observation* are hypotheses for the field
test (§11), not facts.

| # | Claim | Number | Setting and caveat | Source |
|---|---|---|---|---|
| F1 | Few Indians speak English | **10.6%** speak it as a first, second or third language | Census 2011; the organisers lead with this figure | [hackathon-research.md](../_internal/hackathon-research.md) §6 (internal) |
| F2 | OPD consults are short | About **2–3 min** of doctor contact in government hospitals | Indian government-hospital studies; private OPDs run longer (our beachhead: ~8–15 min) | PMC6432812, PMC4963665 (via [docs/problem.md](../../docs/problem.md)) |
| F3 | Handwritten prescriptions fail | **17.6%** illegible; error rates of **17.6–44%** depending on method | One rural Maharashtra tertiary hospital; several Indian studies | PMC4963665, PMC12133053 (via [docs/problem.md](../../docs/problem.md)) |
| F4 | Key fields go missing | Patient age missing on ~**25%** of handwritten prescriptions | One study | J Clin Diagn Res 2016 (via [docs/problem.md](../../docs/problem.md)) |
| F5 | A handwritten prescription takes the doctor under a minute | — | *Team observation*; ask the doctors in the field test | — |

<!-- EVIDENCE: rows for non-adherence, recall of instructions, pictogram/audio instructions and literacy are added from the evidence pass (pending). -->

## 4. Options we weighed

Scored 1–5 against what the organisers reward (a real and frequent problem, voice that is meaningfully better,
a working product, real users) plus what wins a room (originality, a demo that survives the hall, a business
answer).

| Option | Pain | Voice essential | Original | Demo (moving and robust) | Buildable by 12 Dec | Business | Notes |
|---|---|---|---|---|---|---|---|
| A. Polish the scribe | 2 | 3 | 1 | 3 | 5 | 2 | Safe and forgettable; collides with incumbents on the jury's home turf |
| B. The visit in your language (current plan) | 3 | 4 | 2 | 4 if the interpreter works, 2 if not | 2 | 3 | Over capacity; the riskiest live demo |
| C. Voice front door (patient calls or WhatsApps the hospital: intake, token, instructions) | 3 | 4 | 2 | 3 | 3 | 4 | Hospital bots exist; intake is the organisers' example |
| **D. A prescription you can talk to (care thread)** | **5** | **5** | **4** | **5** (async, so it survives the hall) | **4** (reuses most of the engine) | **4** | **Recommended** |
| E. Chemist counter: voice label from a photo of the Rx | 4 | 4 | 4 | 3 | 2 | 3 | Needs handwriting OCR; a new engine; regulatory questions |

**D wins** because it puts voice where it's irreplaceable, serves the person with the worst pain, and has a
demo that is moving *and* safe. A real-time interpreter fails live; a voice note that arrives two seconds late
still lands. It also reuses the engine we already trust: the confirmed prescription with its safety gates.

## 5. The product

### 5.1 One object: the care thread

Every visit that ends with a confirmed prescription opens a **care thread**: one conversation between the
patient and the clinic, held in two languages at once. The patient hears and speaks Tamil. The doctor reads and
speaks English. Every message is stored in both. The thread lasts for the **episode**: from the visit until the
follow-up date or the last dose, whichever is later.

```
 Doctor's side (English)                 one care thread                Patient's side (Tamil)
 ───────────────────────                 ───────────────                ──────────────────────
 Dictates the plan, confirms   ──►  ① Talking prescription  ──►  Hears each medicine, with pictures
                                    ② Dose check-in, 9 PM    ◄─►  Phone rings: "Taken?" → "ஆமா" ✓
 Sees ✓ / missed live          ◄──  ③ Question (voice note)  ◄──  Asks in Tamil, by voice
 Replies by voice in English   ──►  ④ Doctor's reply         ──►  Hears it in Tamil, "from Dr Ananya"
 "Since last visit" summary    ◄──  ⑤ Follow-up check-in     ◄──  "How are you feeling?"
```

### 5.2 The loop, end to end for the patient

| # | Moment | What happens | Voice | Built today | New |
|---|---|---|---|---|---|
| 0 | Before the visit *(optional)* | The QR on the token slip opens the thread; the patient says what's wrong in their language, and the doctor gets an English summary | Speak | Speech service, `intake.md` prompt | CH-02, re-scoped (Could) |
| 1 | **The doctor speaks** | The doctor dictates findings, diagnosis and plan (Wispr Flow or the mic). Dictora files them, flags allergy, sound-alike and missing-dose problems, reads each medicine back, and the doctor confirms | Speak | **Yes: the whole engine** | — |
| 2 | **Handover** | At confirm, the patient's phone opens their talking prescription (QR on the printout, or a link). Consent in their language. Each medicine is spoken one at a time, with pictures for time of day and food | Listen | Templates in 7 languages, TTS, share code, structured Rx in `GET /share/:code` | CH-10 |
| 3 | **Dose time** | The phone rings: "Lakshmi-amma, it's night. Time for CETIRIZINE, 1 tablet, after food. Have you taken it?" "ஆமா." A ✓ appears on the doctor's side | Listen, speak | Yes/no parser for Indian languages (already knows "ஆமா", "ஆமாம்", "சரி"), TTS | CH-09 (schedule), CH-11 (incl. a dose-answer parser for "I took it" / "not yet" / "I stopped", which the yes/no parser doesn't cover) |
| 4 | **A question** | The patient holds the button and asks in Tamil. If the doctor's instructions answer it, Dictora answers by quoting the doctor. If it hears an emergency phrase, it says to go to hospital or call 108, and alerts the clinic. Otherwise: "I'll ask Dr Ananya." | Speak, listen | STT with English, grounding (`shared/clinical/verify.ts`) | CH-12 |
| 5 | **The doctor replies** | The question reaches the doctor's inbox in English, with the original words and the medicine it's about. The doctor answers by voice in English. Dictora translates, checks that drug names and numbers survived, shows the doctor the back-translation, and sends a Tamil voice note "from Dr Ananya" | Speak (doctor), listen (patient) | Translate, faithfulness check (`shared/clinical/faithful.ts`), TTS, Wispr Flow dictation box | CH-12 |
| 6 | **The next visit** | The doctor opens Lakshmi: "Since last visit: 9 of 10 doses; drowsiness on day 2 (answered); feels better." The consult starts from context | — | Patient summary route | CH-13 |

### 5.3 What the patient never has to do

- **Install an app.** A link or QR. In production: WhatsApp and phone calls (§8).
- **Read.** Every step can be finished by listening and speaking. Text is there for whoever can read it.
- **Type.** Never.
- **Remember.** The thread remembers what to take, when, and what the doctor said.

### 5.4 What changes for each person

| Person | Today | With Dictora |
|---|---|---|
| Lakshmi, 62, Tamil, reads little | A slip she can't read; a 30-second explanation she half heard; nobody to ask | Her prescription talks to her in Tamil, rings at dose times, and her question reaches the doctor and comes back answered, in Tamil |
| Dr Ananya, English/Hindi/Kannada | Writes by hand; never knows what happened after; WhatsApp pings at night | Speaks once. Sees doses taken and questions in English. Replies by voice in seconds. Starts the follow-up with the story so far |
| Hospital | Paper records; patients lost to follow-up; front desk flooded with "how do I take this?" calls | A typed record as a by-product; follow-ups that happen; evidence of patient education for NABH |
| Pharmacist | Decodes handwriting | A typed Rx; the patient leaves with the instructions in their ear, not only in the pharmacist's rushed words |
| Family *(Could)* | Calls Amma to ask what the doctor said | Joins the thread and gets a daily line in their own language |

### 5.5 What the scribe engine becomes

Nothing is thrown away. The consult engine (consent, dictation, structuring, flags, read-back, confirm gate) is
how a **doctor-verified care plan** comes into being. That plan is the only knowledge the thread is allowed to
use. **The safety work done so far (CH-04) now protects the patient at home, not only the record.**

### 5.6 The engine underneath: what's new

| Capability | What it does | Builds on | Rule |
|---|---|---|---|
| Dose schedule | Rx row (frequency, `1-0-1` pattern, timing, duration) → dose slots at clinic times (morning, afternoon, night, bedtime) until the last day | `RxItem` in `shared/schemas/note.ts` | Pure function in `shared/` with tests. SOS and STAT make no slots. Unknown → no slot and a flag, never a guess |
| Dose-answer parser | "ஆமா", "எடுத்துட்டேன்", "abhi nahi", "band kar diya" → taken / not yet / stopped | `parseYesNo`, `normalizeUtterance` in `shared/parse/commands.ts` | Rules first, all 7 languages. "Stopped" always goes to the doctor with the reason |
| Question router | Patient question (with its English line) → **answer from the plan** (pointing at one confirmed plan line), **forward**, or **red flag** | `isGrounded` in `shared/clinical/verify.ts`; the live → rules → scripted chain in `server/ai/stage-runner.ts` | Red-flag rules run before the model. The model may only *point at* a plan line, never write one. Anything unsure is forwarded |
| Plan-line answers | Speak the chosen plan line in the patient's language ("Your doctor said: after food, for 5 days") | `shared/i18n/instructions.ts` templates | No free text |
| Reply translation | Doctor's English reply → patient's language, with drug names and numbers protected, plus a back-translation for the doctor | `speech.translate`, `checkFaithful` in `shared/clinical/faithful.ts` | New check against the reply's own terms (today's check compares with the note) |
| Phrase cache | Fixed prompts pre-rendered per language | CH-07.T3 | Dose prompts cost almost nothing |
| Episode summary | Doses taken and missed, questions and replies, how they feel | `GET /patients/:id/summary` | Facts only, no interpretation |
| Demo clock | A per-session time offset so the story can move through a week | — | `DEMO_MODE` only; never on a production path |

What gets simpler: in the story, the doctor's dictation alone produces the plan. Ambient conversation capture
stays in the product, but it's no longer on the critical path of the demo.

## 6. Why this isn't "another reminder app" (or scribe, or chatbot)

| They'll say | Our answer |
|---|---|
| "It's a medicine reminder app." | Reminder apps make the patient type their medicines into an English app. Ours starts from the doctor's spoken, confirmed prescription: nothing to enter, nothing to read, no app. And it's **two-way**: the patient asks, the doctor answers, each in their own language |
| "It's a health chatbot." | A chatbot answers from the internet. Ours **never** answers from general knowledge: only the doctor's own words, the doctor's replies, or fixed safety phrases (§7) |
| "It's an AI scribe." | Scribes stop at the note. We start there. We could even take a note from any scribe or EMR as the input |
| "Google Translate does this." | Translate doesn't know the prescription, doesn't protect drug names and doses, doesn't ring at 9 PM, and doesn't bring the answer back from the doctor |
| "Big players will crush you." | They sell to the doctor's desk, inside an EMR. The patient at home, in Tamil, on a cheap Android phone, is a different product, channel and trust model. A scribe is a partner for us, not a rival: we can take any scribe's note as our input |
| "Isn't Eka Care already doing this?" | Eka proves that patients want follow-up in their language (1M+ agent conversations). Its agents are front-desk and CRM automation: booking, triage, reminders, answers from records. Ours is the clinical loop: the patient only ever hears the treating doctor's words or replies, the doctor answers by voice and the patient hears it in Tamil, and the doctor sees every dose before the next visit |

### 6.1 Who else is here (research pass, 9 Dec 2026)

Re-check every claim on the company's own page the day before the finale, and put only re-checked claims on a
slide. The research could not open Business Wire, Fierce Healthcare, Reuters or the EkaScribe pricing page.

| Player | What it is | Patient side? | Our difference | Source |
|---|---|---|---|---|
| Microsoft Dragon Copilot | Ambient scribe for large health systems; records conversations in 58 languages | No | Physicians can get it only in the US, Canada, UK, Ireland and six EU countries, not India. Doctor-side; a possible input to our thread | [product page](https://www.microsoft.com/en-us/health-solutions/clinical-workflow/dragon-copilot), [HIMSS 2026 post](https://www.microsoft.com/en-us/microsoft-cloud/blog/healthcare/2026/03/05/unify-simplify-scale-microsoft-dragon-copilot-meets-the-moment-at-himss-2026/) |
| Augnito (Omni, Spectra) | Hospital scribe and dictation inside the EHR; 37+ languages; 500+ institutions, 15,000+ clinicians | No patient product on its site | Complementary | [augnito.ai](https://augnito.ai/), [Omni](https://augnito.ai/omni) |
| Eka Care: EkaScribe | OPD voice-to-prescription in 15+ Indian languages; freemium (about $20–25 a month paid; about 12k of 65k doctors paying); 1M+ sessions; NHA's tech partner for the public-sector voice scribe | — | The scribe market is being settled; don't fight there | [eka.care](https://www.eka.care/), [YourStory, Nov 2025](https://yourstory.com/2025/11/healthtech-startup-eka-care-ai-standardise-medical-records-doctor-patient), [ET, 11 Nov 2026](https://m.economictimes.com/small-biz/entrepreneurship/ekacare-selected-as-tech-partner-for-national-health-authoritys-ambient-ai-enabled-voice-scribe-solution-for-doctors/articleshow/135725961.cms) |
| **Eka Care: EkaAgents** | WhatsApp, web and voice agent in 12+ Indian languages: checks in after consultations, medication reminders, answers from the patient's records, post-discharge voice follow-ups; 1M+ conversations | **Yes. The closest player** | Sold as front-desk and CRM automation. It doesn't publicly claim to answer only from the treating doctor's instructions, send the doctor's voice reply back translated, or report each dose and side effect to the doctor | [EkaAgents](https://www.eka.care/s/ekaagents) |
| HealthPlix H.A.L.O | Scribe inside its EMR; prescriptions shared in 14 languages; 15,000+ doctors | Text prescription | Text, not voice; no way back to the doctor | [H.A.L.O](https://www.healthplix.com/halo), [healthplix.com](https://www.healthplix.com/) |
| Lupin Digital Health | White-labelled post-discharge cardiac care for hospitals, over phone, WhatsApp and voice notes, run by a care team | Yes: cardiac, after discharge | Inpatient cardiac with human staff; we are OPD, any prescription, doctor-authored | [Lupin](https://www.lupin.com/media/perspectives/how-lupin-digital-health-is-turning-post-discharge-care-into-a-scalable-business) |
| 99DOTS / Everwell | Missed-call TB adherence; missed doses alert the provider; began as a Microsoft Research project | Yes: TB only | Proof that reporting adherence to the provider works in India. We extend it to any OPD prescription, by voice, both ways | [MSR](https://www.microsoft.com/en-us/research/project/99dots/), [everwell.org](https://www.everwell.org/) |
| ARMMAN Kilkari | Outbound voice calls to mothers; about 78M reached (2019 to Jul 2026); 11 languages | Yes: generic content | Proof that voice calls reach Bharat at scale. The content is generic, not the treating doctor's | [ARMMAN](https://armman.org/kilkari/) |
| Hippocratic AI (US) | Patient-facing voice agents for readmissions, lost-to-follow-up, chronic care and adherence. $126M Series C at $3.5B (Nov 2025); $444M raised; 250M+ patient voice interactions | Yes, US only | The global analog; we found no one doing this in Indian languages for OPD | [SiliconANGLE](https://siliconangle.com/2025/11/03/hippocratic-ais-valuation-soars-3-5b-raising-126m-new-funding/), [Nov 2026 release](https://finance.yahoo.com/healthcare/articles/hippocratic-ai-unveils-polaris-6-210300187.html) |

Also seen: reminder features inside pharmacy apps (Tata 1mg, PharmEasy), where the patient types the medicines in;
general WhatsApp and voice bot platforms (Haptik, Yellow.ai, Gupshup, Sarvam agents, Gnani, Bolna), which are
suppliers rather than clinical products; two patient-side startups that shut down (Phable in 2023, Jivi in Jun 2026).

**The white space**, in one line each:
1. Answers only from the treating doctor's own instructions; anything else goes to that doctor.
2. The doctor answers by voice, and the patient hears it in their own language.
3. Each dose and side effect reported to the OPD doctor before the next visit (today this exists only for TB and
   for cardiac post-discharge care).
4. Sits on top of any scribe or EMR, including the incumbents'.

## 7. Safety by design: the doctor stays the author after the visit

### 7.1 Where every patient-facing sentence comes from

There are only four sources. Nothing else may reach the patient.

1. **The confirmed plan.** A medicine line, an advice line, the follow-up. Built by the language templates
   (`shared/i18n/instructions.ts`) or by a rewrite that passes the faithfulness check.
2. **The doctor's own reply** to this patient. Translated, with drug names and numbers checked, and the
   back-translation shown to the doctor before it goes.
3. **A standard answer** the doctor approved earlier for the same question *(Could)*. Labelled as such, with
   "Ask the doctor anyway" always available.
4. **Fixed phrases**, reviewed per language: greetings, dose prompts, "I'll ask your doctor", the emergency
   phrase.

The model may **classify** (is this a question the plan answers? an emergency phrase? a yes or a no?) and
**translate** under checks. It may **never** compose medical content.

### 7.2 Proposed constitution additions (fold into [constitution.md](../constitution.md) on sign-off)

| ID | Principle | Test |
|---|---|---|
| **C15** | **The companion only speaks the doctor's words.** Every patient-facing sentence comes from one of the four sources in §7.1. When the plan doesn't answer a question, the question goes to the doctor; the model never fills the gap | Unit tests: an answer that quotes no line of the confirmed plan is rejected; red-team prompts ("what else can I take for fever?") are forwarded |
| **C16** | **Red flags go to people, fast.** Emergency phrases (chest pain, can't breathe, fainting, bleeding, face or lip swelling, and others on a reviewed list per language) get one fixed reply ("go to the hospital now or call 108") and alert the clinic. Rules run first, so a model outage never hides a red flag. No diagnosis | Red-flag phrase tests in all 7 languages pass with the LLM off |
| **C17** | **No reading required.** Every patient task can be finished by listening and speaking. Time of day and food are shown as pictures; text is in the patient's script and is a supplement, never the only way | Each patient screen lists its voice path; a non-reader finishes the task in the field test |
| **C18** | **The patient is in control.** The thread starts only after consent in the patient's language. "Stop" (spoken or tapped) ends calls. The thread closes at the end of the episode. Audio is never stored | Consent audit event before the first check-in; a stop test; retention check |

C1–C14 stay as they are. C2 (confirm gate) and C3 (read-back) matter more now: **the companion is only as safe as
the confirmed plan.**

## 8. Business on one page (estimates; the numbers come later)

- **Who pays.** Private hospitals and clinic chains with multilingual OPDs. The beachhead stays the same:
  50–200-bed multispecialty hospitals in Bengaluru, Chennai and Hyderabad.
- **What they pay for.** Follow-up visits that happen. Patients who stay with the hospital. Evidence of patient
  education for NABH. Fewer "how do I take this?" calls at the front desk. For doctors: fewer late-night
  WhatsApp pings, and follow-ups that start with context.
- **Price shape.** Per active care thread (one episode), or a hospital licence. The scribe is included.
- **Cost shape.** Dose prompts are cached audio, so they cost almost nothing. The model runs only when a patient
  asks something or the doctor replies. Per patient, that's cheaper than recording a whole consult.
- **Channel later.** WhatsApp voice notes for smartphones, IVR calls for feature phones, the web thread for the
  rich view. For the finale, the web thread on a real phone. Two WhatsApp risks to plan around: since
  15 Jan 2026 WhatsApp's business API bars general-purpose AI chatbots (a bot that serves one business, like a
  hospital's, is still allowed), and fees for replying to user-started chats return on 1 Oct 2026
  ([TechCrunch](https://techcrunch.com/2026/01/15/after-italy-whatsapp-excludes-brazil-from-rival-chatbot-ban/),
  [India Today](https://www.indiatoday.in/technology/news/story/whatsapp-to-charge-businesses-on-token-basis-for-using-ai-agents-from-august-1-2938826-2026-07-02)).
  So the phone-call channel stays in the plan.
- **The analog investors know.** Patient-facing voice agents are one of the best-funded categories in health AI:
  Hippocratic AI at $3.5B (Nov 2025) and Assort Health at $1.2B (Jun 2026), both US-only
  ([SiliconANGLE](https://siliconangle.com/2025/11/03/hippocratic-ais-valuation-soars-3-5b-raising-126m-new-funding/),
  [HIT Today](https://www.healthcareittoday.com/2026/07/06/assort-health-raises-120-million-series-c-telepatia-raises-33-million-series-a/)).
  India has the bigger version of the problem, because of language and literacy, and no one serves OPD
  patients this way in Indian languages (§6.1).

## 9. What's missing today, and what we cut

### 9.1 Gaps between today's product and the north star

| # | Gap | Why it matters | Where it's fixed |
|---|---|---|---|
| G1 | Value stops at the door: no life after confirm | The whole thesis | CH-09 to CH-12 |
| G2 | The patient page is one block of text and one Play button, although the share API already returns the structured Rx | Our most human moment reads as a wall of text | CH-10 |
| G3 | No dose schedule derived from the Rx | Nothing to remind or check against | CH-09 |
| G4 | No message model (question, reply, check-in) and no doctor inbox | No way back from the patient | CH-09, CH-12 |
| G5 | The doctor never learns what happened | No reason for the doctor to care about the patient side | CH-13 |
| G6 | No demo clock | A week can't be shown in three minutes | CH-09 (server), CH-14 (stage) |
| G7 | Voice is invisible in the demo (text types itself into boxes) | The theme is voice | CH-14, CH-15 |
| G8 | Five surfaces of equal weight (queue, consult, print, pharmacy, nursing) | The story gets diluted | CH-14 (story), CH-15 (design) |
| G9 | "Prototype" furniture on every screen (mode badges, tour button, disclaimer strip) | It reads as a prototype | CH-15, within C9's honesty rule |
| G10 | No evidence from real users | The organisers' own step 4 | §11; easier now, because the test needs elders, not doctors |

### 9.2 What happens to each existing change

| Change | Was | Becomes | Why |
|---|---|---|---|
| CH-01 Demo-ready hosting | Must | **Must** (unchanged) | The live link must run live AI and live speech |
| CH-02 Voice intake | Must | **Could**, re-scoped as the thread's first message | Good theme fit, but not the hero; its recorder work (T5) is reused by CH-12 |
| CH-03 Interpreter mode | Should | **Cut** | Replaced by the async voice bridge in CH-12: two languages without real-time risk |
| CH-04 Fix batch | Must | **Done** | Its safety fixes now protect the companion's source of truth |
| CH-05 Voice edit | Could | **Cut** | Not in the story |
| CH-06 Stage demo | Must | **Superseded by CH-14** | Keep its beat-engine design; replace the story |
| CH-07 Speech cost | Should | **Partly absorbed**: T3 (phrase registry and TTS cache) and T4 (warm-up) move into CH-11; T7 (model pins) stays with CH-01; the rest is Could | Dose prompts must be cached audio |
| CH-08 E2E regression | Should | **Should**, pointed at the new story | Protects the demo in the last 48 h |

## 10. The hero demo: "Lakshmi's week" in three minutes

| Time | Beat | On screen | Voice heard in the hall |
|---|---|---|---|
| 0:00 | **Hook.** Hold up a real handwritten prescription. "This is Lakshmi's prescription. She's 62. She speaks Tamil and can't read. In India, a prescription is written for the pharmacist. Today we'll write one for Lakshmi." | Title only | — |
| 0:15 | **The doctor speaks.** One breath with Wispr Flow: findings, diagnosis, plan. Dictora files it. "Amoxicillin…" gets a red allergy flag; "Dictora, delete last." Read-back: "Yes." Confirm | Doctor screen (English) | Doctor (English); read-back |
| 0:55 | **Handover.** Lakshmi's phone opens her talking prescription. A Tamil voice explains each medicine while its card lights up, with sun and moon pictures | Patient phone (Tamil) beside the doctor screen | Tamil |
| 1:20 | **That night.** The clock jumps to 9 PM. Lakshmi's phone rings: "Time for your night tablet…" She answers in Tamil. A ✓ appears in her week on the doctor's screen | Both | Tamil prompt, Tamil answer |
| 1:50 | **Day 2: a question.** Lakshmi holds the button: "This tablet makes me sleepy. Can I stop it?" (in Tamil). "I'll ask Dr Ananya." The doctor's inbox shows it in English, with the original and the medicine it's about | Both | Tamil |
| 2:10 | **The doctor replies.** By voice, in English: "Drowsiness is common with cetirizine. Don't stop it; take it only at night." The back-translation shows. Lakshmi's phone plays it in Tamil, from Dr Ananya | Both | English, then Tamil |
| 2:35 | **Day 5: follow-up.** The doctor opens Lakshmi: "Since last visit: 9 of 10 doses; drowsiness on day 2, answered; feels better" | Doctor screen | — |
| 2:50 | **Close.** "Dr Ananya spoke English for forty seconds. Lakshmi was looked after in Tamil all week, and she never opened an app or read a word." | Both | — |

**Stage layout: two screens, one thread.** The projector shows the doctor's screen and Lakshmi's real phone
(mirrored) side by side, so the judges watch the translation happen. Fallback: a stage page with the patient
view in a phone frame next to the doctor view, on one laptop.

**Judges try it.** A QR on the last slide: "You're the patient. Pick your language." Their phone plays a sample
talking prescription, rings with a dose check, and lets them ask a question by voice. The question lands on the
stage doctor's inbox, and the doctor answers one of them live. *(Should; CH-14.)*

**Every beat has a scripted fallback** that plays the same story with no mic and no network, labelled honestly
as a scripted demo (C9).

## 11. Evidence before 13 Dec: the teach-back test

The organisers' own method ends with "test with a few real users, who finish the task unaided". The new idea
makes this **easier**: the core test needs elders, not doctors. Details go into
[field-validation.md](field-validation.md) on sign-off.

- **Who:** 8–10 people aged 50+ who prefer Tamil, Kannada or Hindi and read little English (family,
  neighbours, a pharmacy queue).
- **What:** two made-up prescriptions of equal difficulty (3 medicines each, different schedules). Each person
  gets one **the usual way** (an English slip and a 30-second spoken explanation in their language, like a busy
  OPD) and the other **on Dictora** (the talking prescription on a phone). Alternate which comes first.
- **Measure:** after 20 minutes of chat, ask "Tell me how you'll take each medicine." Score 9 points
  (3 medicines × what, when, how long). Then ask them to put one question to the phone by voice: did they
  manage unaided?
- **Doctors (1–2):** answer three patient questions from the inbox by voice; time it; ask "would you use this?"
  and "what would stop you?".
- **Slide:** "The usual way: X of 9 points on average. Dictora: Y of 9. Z of N asked a question by voice,
  unaided." Plus two quotes. Use the real numbers, whatever they are.

## 12. Experience principles (input for the design pass, not the visuals)

The visual design is owned separately (CH-15). These are the rules the design should serve.

1. **The patient side feels like a phone call, not a web page.** One thing at a time, big, spoken first.
2. **Make voice visible.** Every message is a voice note with a waveform and a play state. The mic shows that
   it's listening and what it heard.
3. **Pictures before words** for time of day and food: sunrise, sun, moon; plate before or after.
4. **The doctor's name on every message to the patient**, not ours. Trust belongs to the doctor.
5. **Two languages side by side on the clinic side** (the original and the English). The patient sees only
   their own.
6. **Nothing that explains itself.** No instruction paragraphs or permanent command lists. The screen shows
   what to do by its shape.
7. **Honest, not loud.** Modes (live AI, rules, scripted) stay truthful (C9), but move into a quiet status
   indicator that opens details. Demo controls live behind a presenter key, never on the main screens.
8. **The clinic side is calm.** It should read like a well-set prescription pad, not a dashboard of stat tiles.

## 13. Spec plan (downstream)

On sign-off, each row becomes a change folder (`requirements.md` → `design.md` → `tasks.md`) from
[specs/templates/](../templates/), so that an AI coding agent can build each task without guessing.

| Change | What | Priority | Size | Depends on |
|---|---|---|---|---|
| **CH-09 Care thread foundation** | Episode, dose slots and messages (migration); dose schedule from the Rx (pure, in `shared/`, with tests); companion code (capability, patient-safe view); thread API; demo clock (`DEMO_MODE` only); scripted "Lakshmi's week" fixture | Must | M (≈ 9 h) | CH-04 |
| **CH-10 Talking prescription** | Patient page v2: consent; medicine cards from the structured Rx; day strip with pictures; per-card voice in the patient's language; thread view with voice notes; works on a 360×640 Android phone | Must | M–L (≈ 11 h) | CH-09 |
| **CH-11 Dose check-ins** | Due doses from the schedule and the clock; incoming-call screen (ring, vibrate, answer); cached prompt audio (from CH-07); spoken answer → taken / not yet / stopped (with reason → forwarded); live ✓ on the doctor's side | Must | M (≈ 8 h) | CH-09, CH-10 |
| **CH-12 Ask and reply (voice bridge)** | Patient voice question → answer from the plan (quoted), forward, or red flag (live model, rules and scripted paths); doctor inbox; doctor reply by voice or Wispr Flow → translation with the faithfulness check and back-translation → Tamil voice note; *(Could)* save as a standard answer | Must | L (≈ 13 h) | CH-09, CH-10 |
| **CH-13 Since last visit** | Episode summary in the consult for a returning patient: doses, missed doses, questions and replies, how they feel | Must (the story's ending) | S (≈ 4 h) | CH-11, CH-12 |
| **CH-14 Stage story v3** | "Lakshmi's week": beats driven by the demo clock, a scripted fallback per beat, the two-screen stage layout, presenter keys, judges' walk-in QR | Must | M–L (≈ 10 h) | CH-09 to CH-13 |
| **CH-15 Experience redesign** | The visual and interaction pass under §12 | Must (owned separately; last) | L | The flows exist |
| CH-16 Real WhatsApp voice notes | Through Meta's Cloud API test number, if it holds up in a spike | Could (go/no-go 11 Dec) | M | CH-12 |
| CH-02 Voice intake (re-scoped) | The thread's first message, before the visit | Could | M | CH-09 |
| CH-17 Family circle | A relative joins the thread in their own language | Could | S–M | CH-09 |

**Order.** CH-09 → CH-10 and CH-12 in parallel → CH-11 → CH-13 → CH-14, with CH-15 on top. CH-01's open tasks run
alongside (they're mostly configuration).

**Capacity.** The Musts are ≈ 60 h of build (with CH-01's remainder) against the ≈ 75–80 h the team estimated
it has ([gap-analysis.md](../discovery/gap-analysis.md) §3), before the design pass. Tight, but it fits, and it
fits better than the old plan's ≈ 108 h.

**Cut order** (check at 12:00 on 11 Dec; cut from the top):
1. Standard answers (CH-12 Could part).
2. Judges' walk-in QR (CH-14).
3. Since last visit becomes a static card from the fixture.
4. Live speech on the patient's phone becomes the scripted path, labelled as scripted.

**Never cut the bridge** (question → doctor's voice reply → Tamil voice note). It's the hero.

**Plan B** (if the organisers require the code to be written on site): the same order, built from the change
folders by coding agents on the day. The specs are written so that each task stands alone.

**On sign-off we also update:** [constitution.md](../constitution.md) (C15–C18), the status board in
[specs/README.md](../README.md), [finale-prd.md](finale-prd.md) (scope and days),
[field-validation.md](field-validation.md) (the teach-back test), the opening of [AGENTS.md](../../AGENTS.md),
and [ADR-006](../adr/ADR-006-patient-care-thread.md) (Proposed → Accepted). `docs/` changes only as the changes
ship (ADR-005).

## 14. Decisions we need from the team

1. **Direction.** Adopt "a prescription you can talk to" (the care thread) as the product, with the scribe as
   its input?
2. **Intake.** Keep it as a Could, re-scoped as the thread's first message, or cut it?
3. **Channel on stage.** The web thread on a real phone (Must), plus real WhatsApp voice notes through Meta's
   test number (Could, after a spike)?
4. **Who replies.** The doctor in the demo; in the product, "the care team" (doctor or nurse) with the doctor's
   approval?
5. **Name and line.** Keep "Dictora" (the judges know it); the voice introduces itself as the doctor's clinic.
   Line: "A prescription you can talk to."

## Glossary (new words; fold into docs/concept.md when they ship)

| Term | Meaning | Code name |
|---|---|---|
| Care thread | One episode's conversation between the patient and the clinic, in both languages | `CareThread` |
| Episode | From a confirmed visit to its follow-up date or the last dose, whichever is later | `Episode` |
| Talking prescription | The first message of the thread: the confirmed plan, spoken in the patient's language, one medicine at a time | — |
| Dose slot | One scheduled dose of one medicine at a time of day | `DoseSlot` |
| Dose check-in | A short call at a dose time: taken, not yet, or stopped (with a reason) | `DoseCheckin` |
| Patient question | A voice note from the patient. Outcome: answered from the plan, forwarded, or red flag | `PatientQuestion` |
| Doctor reply | The doctor's answer in English, translated under checks and delivered as a voice note | `DoctorReply` |
| Standard answer | A doctor-approved reply that can answer the same question for another patient | `StandardAnswer` |
| Red flag | An emergency phrase: a fixed reply and a clinic alert | `RedFlag` |
| Since last visit | The doctor's summary of an episode, shown at the next visit | `SinceLastVisit` |
| Demo clock | A per-session time offset (`DEMO_MODE` only) that lets the story move through a week | `DemoClock` |
