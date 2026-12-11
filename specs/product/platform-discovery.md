---
title: Platform discovery (patient first)
purpose: The team's five patient-first ideas (10 Dec 2026), expanded, with the tensions to decide on purpose and the questions to answer before we write the platform spec. Answers are recorded in the decision log (§5).
read-when: Before formalising the platform, writing any change folder for these ideas, or starting the redesign.
owns: the idea list (P1–P5), open questions (by ID), the decision log
status: Answered (10 Dec 2026). The decisions in §5 are formalised in platform.md; the questions left open are listed there in §11.
---

# Platform discovery: patient first

> **How to use this file.** §2 expands each idea; §3 lists what must be decided on purpose; §4 holds the
> questions with suggested defaults (★ = answer first). Answer by ID ("P4.1: a + b"; "P1: defaults OK"). Each
> answer goes into §5. When the ★ questions are answered, we write the platform spec, then the change folders,
> then the redesign.

## 0. The vision, in the team's words

> "All of these ideas put the patient first, instead of the hospital, the medical industry or the
> manufacturers. Unlike a hospital maintaining the patient record, the patient can maintain their whole history
> across hospitals, scans, prescriptions and diseases, and we can give them reminders to stay healthy. In audio,
> in all languages."

Working order: **get it working → get it right → get it fast.** Build on the current UI first; a full
end-to-end redesign follows.

## 1. One spine, five ideas

The spine is **a health record the patient owns**, built from what their doctors say, in the patient's own
language. Each idea is a way of using it.

```
                    ┌────────────────────────────────────────────────┐
                    │      The patient's own health record           │
                    │ conversations · notes · prescriptions · reports│
                    │ scans · bills — by voice, in any language      │
                    └────────────────────────────────────────────────┘
   Before a new doctor          In the room                     After the visit
   ───────────────────          ───────────                     ───────────────
   P4 The next doctor           Scribe (built today)            P2 Talk to my prescription
      knows my story            P5 Patients like this one       P1 Find my medicines nearby
                                                                P3 Is it covered here?
                                                                Reminders to stay healthy
```

[north-star.md](north-star.md) (9 Dec, Proposed) is an input: its care thread is close to P2, and its safety
analysis applies to P2, P4 and P5. Whether its parts stay is question A6.

## 2. The ideas, expanded

### P4 · The next doctor knows my story (the main idea)

**As the team described it.** When a patient moves from doctor A to doctor B, they carry scans and bills, but
not the detailed diagnostic picture. Dictora has listened to the consultations, so it helps doctor B understand
the case. Doctor B can ask questions, read the transcripts, see the record and history, and get suggested
follow-up questions drawn from previous sessions.

**How it could work.**
1. **Case brief.** One screen, a 30-second read: who the patient is, active problems, what was tried and how it
   went, allergies, and what is still open. Every line links to its source: a moment in a conversation, a
   prescription or a report.
2. **Ask the record.** Doctor B asks by voice or text ("Any antibiotics in the last three months?"). The answer
   says where it came from. If the record doesn't say, the answer says so.
3. **Transcripts** in the patient's original words and in English, searchable.
4. **Open loops become follow-up questions.** Whatever earlier sessions left open: pending tests, symptoms to
   recheck, side effects reported, medicines the patient stopped and why, follow-ups not done.
5. **Sharing.** The patient shows a QR at the new clinic and agrees, in their language, to share for a limited
   time. Doctor B opens the brief in a browser.

**Why it's strong.** The pain is real and frequent: patients repeat their history badly, the reasoning gets lost,
and tests get repeated. Voice is how the record gets made. It is patient-first by construction. And it grows out
of what we already have.

**What's hard.**
- Where the conversations come from when doctor A doesn't use Dictora.
- What a doctor confirmed versus what a machine summarised.
- Consent, and what the patient may hide.
- Follow-up suggestions versus the "never suggests" rule.
- Novelty: checked on 10 Dec (below).

**What we already have.** Transcript segments in the original language plus English; structured notes;
grounding (`shared/clinical/verify.ts`); the patient summary route; returning-patient lookup.

**What the research found (10 Dec).**
- **Nothing found that combines the pieces.** Each piece exists separately:
  - consent-based sharing of documents (ABDM);
  - scribes that serve the treating doctor (Eka, Abridge);
  - patients asking questions of their own records: ChatGPT Health, launched Jan 2026; record linking is US-only
    ([The Hindu](https://www.thehindu.com/sci-tech/technology/openai-launches-chatgpt-health-to-connect-medical-records-wellness-apps/article70485015.ece));
  - pre-visit summaries for clinicians from one practice's own data: Navina, $55M Series C, Mar 2025
    ([MedCity](https://medcitynews.com/2025/03/venture-capital-digital-healthcare-ai/)).
- **Closest: Eka Care.**
  - It has a scribe, an EMR, an ABDM record app in 12 languages (about 65k doctors and 18M users), and backing
    from the NHA.
  - Its founder calls the patient app a showcase for its APIs; the money comes from the doctor side.
  - No patient-side AI summary, Q&A or next-doctor brief is described
    ([YourStory, Nov 2025](https://yourstory.com/2025/11/healthtech-startup-eka-care-ai-standardise-medical-records-doctor-patient)).
- **Abridge started patient-facing.**
  - In 2020 it offered a free app that helped patients remember their visits
    ([NEXTpittsburgh](https://nextpittsburgh.com/latest-news/cant-remember-everything-from-that-telemed-call-abridge-has-a-free-app-for-that/)).
  - It grew by selling to health systems: $5.3B valuation, Jun 2025
    ([TechCrunch](https://techcrunch.com/2024/06/18/how-abridge-became-one-of-the-most-talked-about-healthcare-ai-startups/),
    [Livemint](https://www.livemint.com/companies/start-ups/abridge-whose-ai-app-takes-notes-for-doctors-valued-at-5-3-billion-at-funding-11750765992034.html)).
  - Why it moved is not confirmed.
  - The lesson: recording on the patient's side works as a way in, but the money came from health systems. This
    is relevant to B1.
- **India:** no app found where patients record and summarise their own visits (the research couldn't prove none
  exists).
- **What's genuinely new:**
  - consult transcripts become a portable record that the patient owns and shares by consent;
  - the user is the *next* doctor;
  - every line cites its source;
  - the follow-up questions come from what earlier visits left open.
- **Positioning line:** "Eka writes the note for the doctor in the room. We hand the next doctor, anywhere, the
  patient's whole story, every line cited, plus the questions left open."

### P2 · Talk to my prescription (the aftercare thread)

**As the team described it.** The patient asks questions and doubts. The in-platform AI replies from the doctor's
earlier conversation. There's an option to search the internet, flagged clearly as possibly not accurate for them
in particular. The patient can speak in their language and hear the answer in it, or type, like a chat.

**How it could work.**
- **Answer order.** First, the patient's own doctor's words: the confirmed note, and perhaps what the doctor said
  during the visit, quoted with the source.
- **If those don't cover it:**
  - "Ask my doctor": the question is forwarded, and the doctor's reply comes back by voice, translated.
  - "Search the internet": general information from trusted sources, with a spoken and visual warning, never
    overriding the doctor's instructions.
- **Voice and text** in any language.
- **Red flags** get "go to the hospital now / call 108".
- **(If kept)** dose reminders and check-ins.

**Why it's strong.** It reaches the patient where voice is the only workable interface. The care-thread analysis
in north-star.md §1–§7 applies.

**What's hard.**
- Where internet answers stop: general education versus personal advice.
- How someone who can't read hears the warning.
- Whether the unconfirmed visit transcript may be used as a source.

**What we already have.** Speech in and out in 7 languages, the faithfulness check, grounding, instruction
templates, the share page with the structured prescription.

### P1 · Find my medicines nearby

**As the team described it.** Many hospitals have no pharmacy attached, so the patient should be able to find the
nearest pharmacy that has all the medicines they need.

**How it could work.** "Where can I get these?" (by voice) brings up:
- pharmacies near the patient that have all the medicines;
- distance, whether they're open now, and the price for the full course;
- cheaper generic options;
- if no pharmacy has everything, the best alternative;
- call, directions, or send the prescription ahead.

**Why it's strong.** Small, concrete and patient-first. It saves the walk from chemist to chemist, which is worst
for elders.

**What's hard.**
- Real-time stock data across Indian pharmacies may not exist publicly (being checked).
- Generic substitution touches pharmacist and doctor rules.

**What we already have.** The structured prescription with generic names; the formulary.

**What the research found (10 Dec).**
- There's no public, real-time stock feed across pharmacies in India.
- Real and usable now:
  - pharmacy and Jan Aushadhi Kendra locations;
  - NPPA ceiling prices and MRPs, through the Pharma Sahi Daam app
    ([Pharmabiz](https://www.pharmabiz.com/NewsDetails.aspx?aid=186756&sid=2));
  - Jan Aushadhi prices, 50–80% below branded equivalents, across 15,000+ Kendras as of Mar 2025
    ([Free Press Journal](https://www.freepressjournal.in/india/jan-aushadhi-diwas-2025-over-15000-kendras-providing-affordable-medicines-says-union-health-minister-jp-nadda),
    [Lapaas Voice](https://lapaasvoice.com/government-raises-pharmacy-margins-to-30-targets-25000-jan-aushadhi-stores/)).
- Every Kendra now has to bill through the government's own software, so a tie-up with the agency that runs Jan
  Aushadhi (PMBI) could give real stock later.
- **Honest demo:** real locations and real prices; simulated stock, labelled as demo stock.
- **Pilot:** 5–20 partner pharmacies near one hospital share a daily stock export from their billing software.
  A pharmacist confirms and holds the medicines before the patient travels.

### P3 · Is it covered here? (insurance)

**As the team described it.** For a big surgery or treatment, the patient checks whether that service is insurable
at that particular hospital.

**How it could work.** Four levels, narrowest first:
1. Is this hospital cashless for my insurer or scheme?
2. Is this procedure covered under my policy (waiting period, exclusions, sub-limits, room-rent cap, co-pay)?
3. What would I probably pay myself?
4. What do I need for pre-authorisation?

All by voice, in the patient's language. The procedure can come straight from the doctor's plan.

**Why it's strong.** Almost everyone has felt this pain, investors included. Patient-first.

**What's hard.**
- Data: empanelment lists, policy wordings, package rates.
- Correctness and liability.
- It can easily grow too big.

**What we already have.** Nothing specific. The doctor's plan ("advised cataract surgery") could trigger it.

**What the research found (10 Dec).**
- **PM-JAY:**
  - 60 crore+ people in about 12 crore families, with ₹5 lakh of cashless cover per family per year.
  - Since Oct 2024, everyone aged 70+ is covered too: about 6 crore seniors, 1.42 crore Vay Vandana cards issued.
  - 39,728 empanelled hospitals
    ([PTI via ThePrint, 6 Dec 2026](https://theprint.in/india/ab-pm-jay-scheme-crosses-milestone-of-50-crore-ayushman-cards/3119047/)).
- Hospitals are empanelled for particular specialties, so "this hospital is empanelled" may not mean "this
  procedure is covered here". This is unverified, but the design must handle it.
- **Private insurance:** IRDAI's May 2024 master circular requires a cashless decision within 1 hour and discharge
  approval within 3 hours
  ([ET Health](https://health.economictimes.indiatimes.com/news/insurance/cashless-claims-within-an-hour-and-discharge-from-hospital-in-3-hours-says-irdais-master-circular/110555280)).
- **The pain is large:**
  - In FY24 insurers disallowed ₹15,100 crore, 12.9% of the ₹1.17 lakh crore claimed
    ([Business Standard](https://www.business-standard.com/industry/news/health-insurers-disallowed-claims-worth-rs-15-100-cr-during-fy24-irdai-124123000562_1.html)).
  - Of one claims-help firm's 11,845 cases, 71% had a deduction. That's the firm's own data
    ([Outlook Money](https://www.outlookmoney.com/personal-finance/health-insurance-makes-up-645-per-cent-of-insurance-samadhan-complaints-court-cases-take-nearly-three-years)).
- NHCX connects hospitals and insurers; patients don't use it to check coverage.
- No product was found that answers "is procedure X covered at hospital Y under my policy" (the research couldn't
  prove none exists).
- **The narrowest version that is useful and safe:**
  - **PM-JAY (including 70+), by voice:** is this hospital empanelled for the right specialty? Is this procedure on
    the package list, and at what rate? Then send the patient to the hospital's Ayushman Mitra desk or the 14555
    helpline. **Never say "you are covered".**
  - **Private insurance:** explain the IRDAI rights, and point out risks found in the patient's own policy
    document (room-rent cap, sub-limits, waiting periods). Then hand over to the TPA desk.

### P5 · Patients like this one (similar cases)

**As the team described it.** For the doctor: has this hospital seen a similar patient, theirs or another
doctor's? Show a similarity percentage, what that doctor gave or suggested, and how that patient is doing now.
This can be shown to the current patient to build trust, and it helps the doctor direct the case.

**How it could work.**
- **For the doctor:** de-identified similar past cases, with what matches and what differs, what was done, and
  how they progressed. The outcomes come from follow-up visits and P2 check-ins.
- **For the patient:** aggregate figures only ("14 similar patients here; 12 felt better within 5 days").

**Why it's strong.** Real AI depth on the doctor's side. It feeds on our own outcome data from P2, a loop that
competitors don't have.

**What's hard.**
- Privacy: another patient's identity must never show, and small numbers can re-identify people.
- "What that doctor gave" counts as a treatment suggestion under today's rule.
- A percentage implies more precision than a small dataset can give.
- The demo needs a synthetic set of past patients.

**What we already have.** Structured notes (diagnosis, prescription, findings) to compare. Nothing for
similarity yet.

**What the research found (10 Dec).**
- **The idea has a name and a history.**
  - Stanford's "Green Button" (Longhurst, Harrington & Shah, *Health Affairs* 2014;33(7):1229–35;
    [PubMed](https://pubmed.ncbi.nlm.nih.gov/25006150/)).
  - Atropos Health sells it in the US ($33M, May 2024; [news](https://www.atroposhealth.com/news)).
  - In India, 4baseCare uses similar-patient cases to help choose cancer treatments (headline only).
- **The biggest risk:** P5 turns confounded observational data into what amounts to treatment advice. That's a
  clinical-validity problem, and probably what makes software a regulated medical device.
  - CDSCO finalised its medical device software guidance on 21 Jul 2026
    ([Pharmabiz](https://www.pharmabiz.com/ArticleDetails.aspx?aid=187330&sid=1)).
  - Whether a tool like P5 counts as a device, and in which risk class, is unverified: the full text couldn't be
    read.
- **Privacy:** the DPDP Rules were notified in Nov 2025
  ([TOI](https://timesofindia.indiatimes.com/technology/tech-news/dpdp-rules-2025-rules-explained-as-they-come-into-effect-what-they-mean-for-you/articleshow/125325252.cms)).
  - Using past patients' records to guide today's patient is a new purpose, so it needs consent or strong
    de-identification.
  - A count shown to a patient from one hospital can identify people when the groups are small.
  - These points need checking with a lawyer.
- **What this means for the defaults:** keep P5 for doctors, show no medicines, show a group only above a
  minimum size, and label it "reference, not advice".

## 3. Tensions to decide on purpose

| Area | Today's rule | Ideas that touch it | Choices |
|---|---|---|---|
| **Never suggests** | [AGENTS.md](../../AGENTS.md) hard rule 1 and [constitution](../constitution.md) C1: Dictora never suggests a diagnosis, medicine, dose, test or treatment the doctor didn't say | P2 internet answers · P4 follow-up questions · P5 "what that doctor gave" | Keep strict · relax for doctors only, clearly labelled · relax for both, with warnings |
| **Privacy and consent** | Data stays in the hospital's container; patient pages show only first name and token | P4 a patient-owned record shared across hospitals · P5 other patients' cases | Consent per share, time-limited and revocable · de-identification and a minimum group size |
| **Honesty** | C9: never present scripted or rules output as live | P1, P3 and P5 on demo data | Label demo data honestly, quietly |
| **Scope** | The Musts must fit the time we have | Five ideas plus a full redesign in about 2.5 days | A hero, supporting ideas and a cut order (A5) |

## 4. Questions

★ = answer first; these change the architecture or the story. Every other question has a suggested default, and
"defaults OK" accepts it.

### A. Time, team and order
- **A1 ★** Do the organisers allow building before 13 Dec, or must finale code be written on site?
- **A2 ★** Do we know the finale format yet: pitch length, demo slot, Q&A length, judging criteria?
- **A3** Who is building, and how many hours does each person have until the night of 12 Dec? Are you doing the
  redesign yourself?
- **A4 ★** Build all five, then formalise the platform, then redesign: when do features freeze and the redesign
  start? *Suggested: features working by 11 Dec 22:00; redesign on 12 Dec; code freeze 12 Dec 22:00.*
- **A5 ★** If time runs short, which idea do we never cut, and in what order do the others go? *Suggested: never
  cut P4; then cut P5, P3, P1, P2, in that order.*
- **A6** Yesterday's proposal (north-star.md: the doctor's voice replies, dose check-ins, "since last visit",
  safety rules C15–C18): fold it into P2, keep parts of it, or drop it?

### B. Platform shape
- **B1 ★** Who owns the record? (a) the patient, across hospitals; (b) the hospital, and the patient gets a copy;
  (c) both: hospitals run Dictora, and the patient holds a portable record. *Suggested: (c).*
- **B2 ★** Patient identity: a phone number with OTP, an ABHA number (mocked for the demo), or both? Today there are
  no accounts.
- **B3** The patient's surface: (a) a web app they can install, (b) a link or QR per visit, as now, (c) WhatsApp.
  *Suggested: (a) for the demo; (c) on the roadmap.*
- **B4** The doctor side: doctors in hospitals that run Dictora, plus a view without an account for any doctor a
  patient shares with? *Suggested: yes.*
- **B5** One line on who pays: the patient, the hospital, insurers, government incentives, or "free for patients,
  hospitals pay"? *Can wait for the deck.*
- **B6** The existing hospital screens (queue, pharmacy board, nursing board, printouts): keep, simplify, or drop
  them from the story?
- **B7** (added 10 Dec) Family access: can the patient add a family member, such as a son or daughter, to her
  record? *Suggested: yes, invited by the patient and removable by her.*

### P4. The next doctor knows my story
- **P4.1 ★** Where do the conversations come from? (a) doctors who use Dictora (doctor-confirmed); (b) the patient
  records the visit on their own phone, with the doctor's OK (works with any doctor; not confirmed); (c) uploads:
  photos or PDFs of prescriptions, reports and discharge summaries; (d) ABHA records (mocked). Pick any.
  *Suggested: (a) + (b) + (c); (d) as a roadmap line.*
- **P4.2** How does doctor B get access? (a) the patient shows a QR and approves in their language, and access
  expires after a set time; (b) an OTP to the patient's phone; (c) a plain link. Can the patient revoke access?
  *Suggested: (a), 24 hours, revocable.*
- **P4.3** What does doctor B see first, and in what order of importance: case brief, timeline, transcripts, chat
  with the record, follow-up questions?
- **P4.4 ★** Follow-up questions: (a) only the open loops from earlier sessions (pending tests, symptoms to
  recheck, side effects, stopped medicines), each with its source; or (b) also the AI's own clinical reasoning
  ("ask about weight loss"), labelled as AI suggestions. (b) changes the "never suggests" rule for doctors.
  *Suggested (after research): (a). It's the part nobody else does, and (b) drifts toward decision support that
  may count as regulated medical-device software.*
- **P4.5** Should doctor B see different labels for what a doctor confirmed and what the AI summarised from a
  patient's recording? *Suggested: yes.*
- **P4.6** Can the patient hide some visits or topics from a doctor they share with (mental or sexual health, for
  example)? *Suggested: yes, per visit.*
- **P4.7** Can doctor B add their own visit to the record so the story continues, and must doctor B use Dictora to
  do that?
- **P4.8** Scans and reports: (a) store and view only; (b) also read the text of reports (lab values, impressions)
  into the record; (c) also interpret the images. *Suggested: (b), never (c).*
- **P4.9** Doctor B asks the record by voice (Wispr Flow or the mic) and by text: in English only, or in any
  language?
- **P4.10 ★** The demo journey. For example: Lakshmi (62, Tamil) sees Dr Ananya (general medicine) twice, then goes
  to a specialist at another hospital (ENT, endocrinology, or orthopaedics for a knee replacement, which would
  also bring in P3). Do you have a case in mind, or a doctor who can help make it realistic?

### P2. Talk to my prescription
- **P2.1** The AI answers from (a) only the doctor-confirmed note; (b) also what the doctor said in the visit (the
  transcript, not confirmed); (c) the patient's whole history. *Suggested: (a) + (b), saying which one it
  quotes.*
- **P2.2 ★** Internet answers: (a) general education only ("what is hypothyroidism?"), with personal treatment
  questions ("can I take X?", "can I stop?") going to the doctor; or (b) any question, with the warning.
  *Suggested: (a).*
- **P2.3** Internet sources: a trusted list (WHO, MoHFW, ICMR, NHS, MedlinePlus) with sources shown, or the open
  web? *Suggested: the trusted list.*
- **P2.4** The warning for people who can't read: spoken before every internet answer, plus its own colour and
  icon? And does the patient choose "search the internet" each time, or does the AI fall back to it on its own?
  *Suggested: spoken and visual; the patient chooses each time.*
- **P2.5** Keep "ask my doctor" (the question is forwarded, the doctor replies by voice in English, and the
  patient hears it in their language)? *Suggested: yes.*
- **P2.6** Keep dose reminders and "did you take it?" check-ins, reported to the doctor? *Suggested: yes.*
- **P2.7** Typed chat in Hinglish or Tanglish written in English letters too? *Suggested: yes.*
- **P2.8** Emergency phrases: one fixed reply ("go to the hospital now / call 108") plus an alert to the clinic?
  *Suggested: yes.*

### P1. Find my medicines nearby
- **P1.1** Data: (a) demo data (seeded pharmacies and stock near the demo hospital), honestly labelled; (b) a real
  source, if one exists (being checked); (c) "send my prescription to nearby pharmacies, and they confirm" (the
  pharmacist replies by tap or voice). *Suggested (updated after research): (a) for the demo, using real pharmacy
  and Jan Aushadhi locations and real prices, with simulated stock labelled as demo stock. For a pilot, partner
  pharmacies' daily stock export, with the pharmacist confirming before the patient travels.*
- **P1.2** Find only, or also reserve, order or deliver?
- **P1.3** Show prices and cheaper generic options (Jan Aushadhi stores, for example)? A substitution needs the
  pharmacist's or the doctor's OK. *Suggested: show prices; label generic options "ask your pharmacist".*
- **P1.4** If no single pharmacy has everything: (a) the best two-store split, or (b) the nearest with the most,
  plus what's missing? *Suggested: (b).*
- **P1.5** Location: (a) the patient's live location, (b) the hospital's address, (c) a home pincode? Which city for
  the demo?
- **P1.6** If the hospital has its own pharmacy: list it like any other (patient first), or first? *Suggested:
  like any other, by distance.*

### P3. Is it covered here?
- **P3.1** Which cover: PM-JAY (Ayushman Bharat), private insurers, CGHS/ESI, employer group policies?
  *Suggested (updated after research): the full check for PM-JAY, including everyone aged 70+. For private
  insurance, only the patient's rights plus the risks found in their own policy document, then the TPA desk.*
- **P3.2** How the patient tells us their cover: (a) pick the insurer and plan, (b) a photo or PDF of the policy
  that the AI reads and then confirms by voice, (c) the policy number, (d) say it ("I have Star Health").
  *Suggested: (b) + (d).*
- **P3.3** Which levels for the finale: (1) is the hospital cashless for my insurer, (2) is the procedure covered
  under my policy, (3) estimated out-of-pocket cost, (4) help with pre-authorisation? *Suggested: 1 + 2; 3 as a
  stretch.*
- **P3.4** Where the procedure comes from: (a) the doctor's plan, automatically; (b) the patient asks about any
  procedure. *Suggested: both.*
- **P3.5** Demo data: which procedures (cataract, knee replacement, appendectomy, angioplasty…) and which
  insurers? Do you have a real policy document, personal details removed, to use as a sample?
- **P3.6** Every answer ends with "indicative only; the insurer decides; confirm at the insurance desk"?
  *Suggested: yes. It never says "you are covered", and it always hands over to a named desk (the Ayushman
  Mitra desk or 14555 for PM-JAY; the TPA desk for private insurance).*

### P5. Patients like this one
- **P5.1** Who sees it: (a) doctors only, or (b) doctors, plus an aggregate view for the patient? *Suggested
  (updated after research): (a) for the finale. A patient view could come later, with consent and only for large
  groups, because counts from one hospital can identify people.*
- **P5.2 ★** What's shown about similar cases: (a) diagnosis, tests and outcomes, but no medicines (keeps the
  rule); (b) also what the treating doctor prescribed, labelled "for reference; you decide" (relaxes the rule for
  doctors only); (c) everything. *Suggested (after research): (a). Showing what was prescribed turns observational
  data into treatment advice, which is probably regulated medical-device software.*
- **P5.3** Similar on what: symptoms, diagnosis, age, sex, conditions, vitals, the meaning of the conversation? Show
  a percentage, or "what matches and what differs"? *Suggested: both, with the percentage shown as bands (high,
  medium).*
- **P5.4** Privacy: the same hospital only (as you said); a minimum number of similar cases before anything shows
  (5, say); never names, dates or other identifiers? *Suggested: yes to all three.* Legal check (10 Dec):
  [p5-privacy-law.md](p5-privacy-law.md).
- **P5.5** "Current progress" comes from follow-up visits and P2 check-ins (how they feel, doses taken)?
  *Suggested: yes; this is the data loop.*
- **P5.6** For the demo: generate a synthetic history of about 150 past patients in the seed hospital, labelled as
  demo data? *Suggested: yes.*

### H. Everything else
- **H1** Languages: keep the 7 (Hindi, Kannada, Tamil, Telugu, Bengali, Marathi, English), or add more (Malayalam,
  Gujarati, Punjabi, Odia)?
- **H2** "Reminders to stay healthy": only what a doctor asked for (follow-ups, repeat tests), or also general
  reminders (check-ups, vaccines, age-based screening) from public guidelines?
- **H3 ★** Which of today's hard rules stay non-negotiable? The doctor confirms every prescription; consent before
  recording; works with zero API keys; one-command Docker; no secrets in git; honest labels for demo and rules
  output.
- **H4** Wispr Flow: still the doctor's dictation engine. Should it also carry doctor B's questions to the record?
  Anything else?
- **H5** Can someone run a short real-user test on 11–12 Dec (5 elders try "talk to my prescription"; 1–2 doctors try
  the next-doctor brief)?
- **H6** The name: keep "Dictora" for the whole platform, or give the patient side its own name?

## 5. Decision log

| ID | Decision | Date | Who |
|---|---|---|---|
| A1 | Building before the 13 Dec finale is allowed. We build now; nothing has to be written on site. | 2026-12-10 | User |
| A2 | The finale format is unknown, and there may be no presentation. The user wants a world-class 1–2 minute marketing video on what the platform does; we plan it at the end. | 2026-12-10 | User |
| A4 | Get every feature working first, with very basic, testable UI and no time spent on looks. Then rethink the look and feel of the whole platform; how to redesign is decided only after that. No freeze dates yet. | 2026-12-10 | User |
| A5 | Nothing is cut: all five ideas (P1–P5) get built. There is no cut order. | 2026-12-10 | User |
| B1 | Both. Hospitals that run Dictora keep their own records; the patient holds a portable copy of every visit and decides which other doctors see it. Hospitals stay the paying channel. | 2026-12-10 | User |
| B2 | Patients sign in with a phone number and a one-time code; an ABHA link is shown with demo data. With no SMS key, the code appears on screen, labelled demo. | 2026-12-10 | User |
| P4.1 | All four sources: Dictora doctors (confirmed note plus transcript); the patient's own recording of a visit with any doctor (with the doctor's OK; labelled "not confirmed by a doctor"); uploads (photos or PDFs, text read by the AI); ABHA records (mocked, labelled demo). | 2026-12-10 | User |
| H3 | Non-negotiable: consent first (C4); the doctor confirms each prescription, with read-back (C2, C3); faithful translation (C5); honest labels (C6, C9). Zero keys, one-command Docker and no secrets (C7, C8) stay because the submission rules require them. "Never suggests" (C1) is settled by P2.2, P4.4 and P5.2. | 2026-12-10 | User |
| P4.4 | Open loops only. Doctor B sees what earlier visits left open (pending tests, symptoms to recheck, side effects to ask about, stopped medicines), each with the visit it came from. No AI clinical suggestions. | 2026-12-10 | User |
| P2.2 | Internet answers cover general education only ("what is hypothyroidism?"), always with the warning. Personal treatment questions ("can I take X?", "can I stop?") go to the patient's doctor. | 2026-12-10 | User |
| P5.2 | Similar cases show the diagnosis, tests, the procedure and current progress, never medicines. Matching uses the diagnosis and the clinical picture (age band, sex, other conditions, key results), never medicines (the user's correction). Whether a planned procedure also narrows the matches is P5.2b. | 2026-12-10 | User |
| P5.1 | Doctors and patients both see individual similar cases (similarity % and progress), as in the original idea. Anything that could identify someone is masked, following Indian law; the masking rules come from a legal check (P5.4). | 2026-12-10 | User |
| P5.2b | When the doctor has planned a procedure, matches are limited to similar patients who had that same procedure, so the progress shown is for the path this patient is on and treatments are never set side by side. | 2026-12-10 | User |
| P4.10 | The demo journey: a 72-year-old Tamil-speaking woman who needs a knee replacement. Her GP's visits and an old X-ray reach an orthopaedic surgeon at another hospital (P4); she sees how patients like her did after the surgery there (P5); PM-JAY's cover for everyone 70+ is checked (P3); she asks about her discharge medicines in Tamil (P2) and finds them near home (P1). | 2026-12-10 | User |
| A6 | Fold yesterday's proposal into P2: "ask my doctor" (the doctor's voice reply played back in the patient's language), dose reminders with check-ins, and the "since last visit" summary, which also feeds P4's brief. C15–C18 become P2's safety rules. This answers P2.5 and P2.6 (both yes). | 2026-12-10 | User |
| B3 | The patient uses a web app: it opens from the visit link or QR, can be added to the home screen, needs no app store and works on a cheap Android. WhatsApp goes on the roadmap. | 2026-12-10 | User |
| A3 | Claude builds from the specs, one change at a time; the user tests each feature and steers. | 2026-12-10 | User |
| B4 | Doctors at hospitals that don't run Dictora get a guest view: a read-only brief, timeline and ask-the-record chat, opened from the patient's share with no account. Hospitals that run Dictora get the full app. | 2026-12-10 | User |
| B6 | Today's hospital screens (queue, intake, pharmacy board, nursing board, printouts) keep working and stay tested, but the demo and the video follow the patient's journey. The consult screen stays as the way Dictora visits enter the record. | 2026-12-10 | User |
| B7 | The patient can invite a family member by phone number, with consent in her language. They see the record, hear the same instructions, get alerts, and can use P1 and P3 for her. She can remove them at any time. | 2026-12-10 | User |
| P4.2 | Doctor B gets access when the patient shows a QR (or doctor B enters a code) and she approves in her language. Access lasts 24 hours, she can revoke it at any time, and she sees every view in a log. | 2026-12-10 | User |
| P4.3 | Doctor B sees the case brief first: problems, current medicines, allergies, key results and open loops, each linked to its source. Timeline, transcripts and chat are one tap away. | 2026-12-10 | User |
| P4.8 | Uploaded reports: the AI reads the text (lab values, the radiologist's impression) into the record, each line linked to the page it came from. It never interprets the images. | 2026-12-10 | User |
| P4.5–P4.7, P4.9 | Accepted defaults: labels separate what a doctor confirmed from what the AI summarised from a recording or upload (P4.5); the patient can hide individual visits, and doctor B sees a note that some are hidden (P4.6); doctor B's own visit joins the record, confirmed for Dictora doctors, labelled for guest doctors who type or dictate a note (P4.7); doctor B asks the record by voice (Wispr Flow or the mic) or text, in any of our languages (P4.9). | 2026-12-10 | User |
| P2.1 | P2 can quote any doctor-confirmed note and visit transcript in her record, across her doctors; each answer names the visit and doctor it quotes. Her own uploads and recordings are quoted only with a "not checked by a doctor" label. | 2026-12-10 | User |
| P2.4 | Internet answers are opt-in: she chooses "search the internet" each time. The answer starts with a spoken warning ("this is general information, not from your doctor") and has its own colour and icon. | 2026-12-10 | User |
| P2.3, P2.7, P2.8 | Accepted defaults: internet answers only from a trusted list (WHO, MoHFW, ICMR, NHS, MedlinePlus), with the source named (P2.3); typed chat also accepts Indian languages written in English letters (P2.7); emergency phrases get one fixed reply in her language ("go to the hospital now / call 108"), and the clinic is alerted (P2.8). | 2026-12-10 | User |
| H2 | Reminders cover only what a doctor asked for: medicines, follow-up visits, repeat tests, physiotherapy. General reminders from public guidelines go on the roadmap. | 2026-12-10 | User |
| P5.1b | P5's patient view shows individual cases only from past patients who opted in to share their de-identified recovery, with every masking rule in [p5-privacy-law.md](p5-privacy-law.md) (10-year age bands, no dates, at least 5 matches, no children or sensitive conditions). The demo uses synthetic data. ABDM's "aggregated form" clause goes to legal advice; one setting switches patients to summaries. | 2026-12-10 | User |
| P1.1 | Real pharmacy and Jan Aushadhi locations and real prices near the demo address; stock is simulated and labelled "demo stock". In a pilot, partner pharmacies send daily stock, and the pharmacist confirms before she travels. | 2026-12-10 | User |
| P1.2 | Once a pharmacy is found she can call it or open directions, and send the prescription ahead so the medicines are ready. Reserve and delivery are out of scope. | 2026-12-10 | User |
| P1.5 | The search starts from her home pincode, said or typed once. The demo is set in Bengaluru, where she lives with her son, so P3 follows Karnataka's rules (PM-JAY runs with the state scheme, AB-ArK). | 2026-12-10 | User |
| P1.4, P1.6 | Accepted defaults: if no single pharmacy has everything, show the nearest one with the most, plus what's missing and where to get it (P1.4); a hospital's own pharmacy is listed like any other, by distance (P1.6). P1.3 (prices and generics) was left unticked, so it's asked again. | 2026-12-10 | User |
| P3.1 | P3 covers PM-JAY only, including everyone aged 70+ (in Karnataka, together with the state scheme, AB-ArK). Private insurance, CGHS and ESI are out of scope, so P3.5's sample private policy is moot. | 2026-12-10 | User |
| P3.2 | She tells us her cover by photographing her card (the AI reads it and confirms by voice in her language) or by saying it ("I have the Ayushman card"). | 2026-12-10 | User |
| P3.3 | P3 gives all four answers: is this hospital empanelled (cashless here?); is the procedure covered; an out-of-pocket estimate; help with pre-authorisation (a document checklist and a draft request for the desk). | 2026-12-10 | User |
| P1.3 | P1 shows each pharmacy's price for her prescription. No generic or Jan Aushadhi substitutes are offered; a Jan Aushadhi store is listed like any other pharmacy when it stocks exactly what was prescribed. | 2026-12-10 | User |
| P3.4, P3.6, P3.7 | Accepted defaults. P3.4: P3 checks the procedure in the doctor's plan automatically, and she can ask about any other procedure; NHA publishes no machine-readable package list, so the demo seeds a curated set ([p3-pmjay-karnataka.md](p3-pmjay-karnataka.md) §6). P3.6: every answer ends "indicative only; the scheme decides", never says "you are covered", and hands over to a named desk (the hospital's Arogya Mitra, SAST 1800 425 8330, or 14555). P3.7 (new): if she has no card yet, P3 says whether she's likely eligible (everyone 70+ is) and how to enrol (Ayushman app or beneficiary.nha.gov.in, Aadhaar e-KYC). | 2026-12-10 | User |
| P5.3 | Each similar case shows a similarity % rounded to the nearest 5, plus what matches and what differs. | 2026-12-10 | User |
| P5.5, P5.6 | Accepted defaults: "how they're doing now" comes from follow-up visits and P2 check-ins (P5.5); the demo has a synthetic history of about 150 past patients at the surgeon's hospital, all labelled demo data (P5.6). | 2026-12-10 | User |
| P3.8 | (New.) P3 tells it as it is for Karnataka: covered in principle; a private hospital needs a government-hospital referral and the state committee's approval for a knee replacement (four Bengaluru pilot hospitals are exempt); some hospitals haven't accepted the 70+ card yet. Then the checklist and the named desk, with each fact's date and source. | 2026-12-10 | User |
| B8 | (New.) The hospitals and doctors in the demo are fictional, so no real hospital seems to use Dictora or to have these patients. Pharmacies stay real (P1.1). | 2026-12-10 | User |
| H1 | Keep the 7 languages: Hindi, Kannada, Tamil, Telugu, Bengali, Marathi, English. | 2026-12-10 | User |
| H4 | Wispr Flow does real work in three places: the doctor's consult dictation (as today), doctor B's questions to the patient's record, and the doctor's replies to "ask my doctor" questions. Every text field still accepts Flow text (hard rule 6). | 2026-12-10 | User |
| H5 | No real-user test before the finale; the pitch relies on the research and the demo. | 2026-12-10 | User |
| B5 | Who pays is decided later, with the video and pitch; it doesn't change what we build. | 2026-12-10 | User |
| H7 | (New.) Dose and follow-up reminders are in-app only: they appear, and are spoken, when she opens the app. Push notifications, calls and WhatsApp go on the roadmap. | 2026-12-10 | User |
| P1.7 | (New.) She lives in Jayanagar, Bengaluru; P1's real pharmacy data is collected around her home pincode there. | 2026-12-10 | User |
| — | Left for the redesign: the name (H6), who owns design (A3b), and the marketing video (A2). | 2026-12-10 | User |
| A7 | (New.) The staged Phase 1 fixes are committed on `fix/stabilise` as the one squashed commit the status board describes; the platform work happens on a new branch, `feat/platform`, cut from it. Nothing is pushed without asking. | 2026-12-10 | User |
| A8 | (New.) CH-02, CH-03, CH-05 and CH-07 are parked until P1–P5 work. CH-06's tour engine and CH-08's end-to-end tests are retargeted to the knee-replacement journey. | 2026-12-10 | User |
| A9 | (New.) The judge tour goes, and so does the idea behind it: no "Start the tour" button, no guided tour or coach marks, no scripted Hindi consultation, and no guided tour after the redesign either. The "Reset demo data" button goes too; a reset stays as `npm run seed`, plus the admin-only API that the tests use. CH-06 is dropped. | 2026-12-11 | User |
| A10 | (New.) The knee-surgery case stays as built-in starting data, and the video uses it. The Demo steps box stays. | 2026-12-11 | User |
| A11 | (New.) A thorough clean that keeps the folder layout (CH-17): remove dead files and code and Round 2 leftovers, one helper per fact, split mixed-concern modules, and add a linter, a dead-code check, CI and the standard repo files. Then design, build the design, and test end to end. | 2026-12-11 | User |
