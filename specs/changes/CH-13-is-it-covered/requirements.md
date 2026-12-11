---
change: CH-13
title: P3 · Is it covered here? PM-JAY in Karnataka
status: In progress
priority: Must
owner: Claude (build), user (test)
depends-on: [CH-09]
constitution: [C1, C5, C7, C9, C10, C11, C18, C19, C21]
---

# CH-13 · Is it covered here? — Requirements

## Why

Before her knee replacement, Meenakshi (72) and her son Karthik need to know whether PM-JAY pays at this
hospital and what to do next. In Karnataka the honest answer is messy [P3.8]: covered in principle, but a private
hospital needs a government-hospital referral and a state committee's approval, and hospitals have not reliably
accepted the 70+ card. P3 says so plainly, with dates and sources, and hands her to the desk
([platform.md](../../product/platform.md) §4.4 and §5 beat 6; fact base:
[p3-pmjay-karnataka.md](../../product/p3-pmjay-karnataka.md)).

## Users and moment

| User | Situation | Need |
|---|---|---|
| Meenakshi, or Karthik for her | At home or at Banyan Tree, before the TKR | Card told once; four honest answers in her language; a checklist and a draft for the desk |
| Dr Vikram | On her shared record (CH-10) | The same four answers in English, compact |
| Arogya Mitra desk | At the hospital | A draft request with every line sourced |

## Scope

- **In:** PM-JAY including 70+ in Karnataka (AB-ArK); card by photo (LLM), demo card, voice or tap; the procedure
  from the doctor's note or any she names; four answers; eligibility and enrolment; checklist; draft; doctor panel.
- **Out:** private insurance, CGHS and ESI [P3.1]; a live empanelment lookup (the NHA site has a captcha, so demo
  data stands in); states other than Karnataka.

## Requirements (EARS)

### CH-13.R1 Fact base
- **R1.1** THE SYSTEM SHALL hold every [P] and [N] fact of the research as `{ id, text, tag, source, sourceUrl,
  asOf }`, and SHALL hold no [UNVERIFIED] statement as a fact.
- **R1.2** THE SYSTEM SHALL keep the curated packages (TKR ₹65,000, THR ₹1 lakh [N]) in `pmjay_package` with tag,
  URL and as-of date, and each hospital's PM-JAY data (specialities, pilot flag, desk) in `hospital.pmjay_json`,
  labelled demo.

### CH-13.R2 Her card [P3.2]
- **R2.1** WHERE an LLM key exists, WHEN a card photo is sent, THE SYSTEM SHALL read the scheme, name and number
  and keep only the last 4 characters. The photo and the full number SHALL never be stored or logged.
- **R2.2** WHERE demo mode is on, THE SYSTEM SHALL offer "Use the demo card": a fictional card, labelled demo.
- **R2.3** WHEN she says or types her cover, THE SYSTEM SHALL parse it with rules in 7 languages (native script
  and romanised), then with the LLM when a key exists and the rules found nothing.
- **R2.4** THE SYSTEM SHALL save a card only after a yes, said or tapped, to "Card ending 4821, in the name …. Is
  that right?" in her language, recording the scheme, last 4, how it was captured, who confirmed it and when.
- **R2.5** A family member with access SHALL be able to do this for her, and the card SHALL show who saved it.

### CH-13.R3 Which procedure [P3.4]
- **R3.1** THE SYSTEM SHALL find the procedure named in her newest confirmed visits with `plannedProcedures()`,
  show its source, and accept any procedure she names (`findProcedures`). It SHALL never infer one from a
  diagnosis (C1).
- **R3.2** IF the procedure is not curated, THEN THE SYSTEM SHALL say "I don't have this one yet; the Arogya Mitra
  desk or 14555 can tell you."

### CH-13.R4 Four answers [P3.3, P3.8]
- **R4.1** Cashless here: the hospital's demo empanelment for the procedure's speciality, labelled demo, plus the
  Karnataka caveats about the 70+ card [N].
- **R4.2** Procedure covered: "in principle" [N]; the private-hospital referral rule and the state committee [N];
  the four pilot hospitals [N]; that reservation for public hospitals is not known [N]; and a government-hospital
  referral found in her record, quoted with its source label.
- **R4.3** Cost: the package, paid by the scheme [N]; covered care is cashless, 3 days before to 15 days after [P];
  free and refunded in Karnataka [N]; "Ask the desk about any charge"; NPPA implant caps as context [P].
- **R4.4** Pre-auth: a checklist "usually asked for" (card, Aadhaar, referral, doctor's note, X-ray report), each
  ticked only when her record has it, with its source; and a printable draft request, every line sourced.
- **R4.5** WHERE no card is known, THE SYSTEM SHALL say that everyone 70+ is eligible and give the enrolment steps
  [P] in her language.

### CH-13.R5 Every answer [P3.6, C21, C5]
- **R5.1** No answer SHALL say "you are covered" or "you are not covered".
- **R5.2** Each fact line SHALL show its tag and date and link its source; record lines show their source label
  (C19); demo data is labelled (C9).
- **R5.3** Every answer SHALL end "Indicative only; the scheme decides" and name the desk: the hospital's Arogya
  Mitra desk, SAST 1800 425 8330, or 14555.
- **R5.4** What she sees and hears SHALL be fixed phrases in her language, with numbers, amounts, phone numbers and
  dates as variables, so they survive (C5).
- **R5.5** WHERE the reader is a doctor, hidden visits and items SHALL be left out (C18).

### CH-13.R6 Surfaces
- **R6.1** The patient app `#/cover`: pick or confirm the hospital (default: the hospital of the visit that
  planned the procedure), then procedure, card and answers, by voice or tap, with visible states (C10, C11).
- **R6.2** The doctor panel `renderCover`: the same four answers in English, compact, from `coverPanel`.

## Voice path, fallback and states (C10, C11)

| Step | Voice path | Fallback | States shown |
|---|---|---|---|
| Hospital | "Is it Banyan Tree …?" yes or no, hospital by hospital | Select | speaking, listening, heard, unclear, no mic |
| Operation | Yes to the planned one, or say its name | Buttons; a text box | same |
| Card | Say it (rules, then LLM); yes or no to confirm | Photo, demo card, tap, last-4 box | same, plus "Reading the card…" |
| Answer | Play: fixed phrases in her language | Read on screen | speaking, sound blocked |

## Latency budget (C12)

The rules answer is local (well under 300 ms). Parsing what she said: rules at once, LLM within its 4 s first-model
budget. A card photo: up to 20 s (`read_card` budget), with "Reading the card…" on screen.

## Success measures

The demo check in the CH-13 brief runs as Karthik; the answer tests pass in all 7 languages.
