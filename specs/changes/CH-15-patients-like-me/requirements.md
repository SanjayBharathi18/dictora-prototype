---
change: CH-15
title: P5 · Patients like this one
status: In progress
priority: Must
owner: Claude (build), user (test)
depends-on: [CH-09]
constitution: [C1, C4, C7, C9, C10, C11, C19, C20]
---

# CH-15 · P5 · Patients like this one — Requirements

## Why

When a doctor plans an operation, the patient and the next doctor both ask "how did people like her do after it,
here?" ([platform.md](../../product/platform.md) §4.5, beat 5). P5 answers from past patients **at the same
hospital who opted in**, after the same procedure, masked by every rule in
[p5-privacy-law.md](../../product/p5-privacy-law.md). The demo uses about 150 synthetic TKR cases at Banyan Tree.

## Users and moment

| User | Situation | What they need |
|---|---|---|
| Meenakshi (72, Tamil), with Karthik | A knee replacement is planned | In Tamil, by voice: how people like her walked at 6 weeks |
| Dr Vikram (Banyan Tree) | Her shared record, planning a right TKR | Similar past cases here, % match, what matches and differs, progress |

## Scope

- **In:** her features from her record; matching within the planned procedure and hospital; masking and k-check;
  per-case progress and a summary; the patient view (spoken) and the doctor panel; the one-time notice; the
  `P5_PATIENT_VIEW` switch; a deterministic synthetic cohort.
- **Out:** deriving cases from real records and P2 check-ins (roadmap, [P5.5]); real consent capture from past
  patients; legal sign-off on ABDM "aggregated form" (p5-privacy-law.md §3).

## Requirements (EARS)

### CH-15.R1 Her features
- **R1.1** THE SYSTEM SHALL derive, deterministically from her record: 10-year age band (top-coded 70+), sex,
  diagnosis group (ICD-10 3-character, by keyword map; knee OA → M17), side, KL grade, diabetes, hypertension,
  BMI band (vitals) and HbA1c band (lab values).
- **R1.2** THE SYSTEM SHALL never read or show medicines (prescriptions, current medicines, medicine lines) (C1, C20).
- **R1.3** IF a feature is not in her record THEN THE SYSTEM SHALL treat it as unknown, leave it out of the
  score and show "not in the record"; absence is never read as "no".
- **R1.4** Every feature taken from her record SHALL carry its source label (C19); profile facts say so.
- **R1.5** WHEN the reader is a doctor THE SYSTEM SHALL leave out her hidden visits and items.

### CH-15.R2 Matching [P5.2, P5.2b]
- **R2.1** THE SYSTEM SHALL compare only with past cases of the **same procedure**: the doctor's chosen one
  (panel) or one planned in her visible notes (`plannedProcedures`); never one inferred from a diagnosis (C1).
- **R2.2** THE SYSTEM SHALL compare only with cases at the **same hospital** (the viewing doctor's; for her, the
  one she picks, else the planning visit's, else the one holding cases for that procedure) that **opted in**.
- **R2.3** THE SYSTEM SHALL score similarity with fixed weights over the R1.1 features, using only what the
  case shows after masking, and show it rounded to the nearest 5 %. A case is "similar" at 80 % or more.

### CH-15.R3 Masking (C20, p5-privacy-law.md §1)
- **R3.1** Every shown combination SHALL be shown for at least k eligible cases at that hospital (k = 5),
  else generalised in order (drop HbA1c, drop BMI, widen age, merge right/left, band KL, coarsen time,
  drop comorbidities) or hidden.
- **R3.2** IF fewer than 5 similar cases remain THEN THE SYSTEM SHALL show nothing but the reason (not the count).
- **R3.3** THE SYSTEM SHALL show no dates (time since surgery in buckets only), names, ids, tokens, doctors or
  free text, and SHALL band small summary counts (fewer than 5 / more than n − 5).
- **R3.4** THE SYSTEM SHALL leave out children, sensitive conditions (flag or ICD group), cases without
  consent and cases less than 6 months old.

### CH-15.R4 What is shown [P5.3]
- **R4.1** Per case: similarity %, what matches and what differs (phrase keys, only from shown fields), time
  since surgery, and progress at 2 weeks, 6 weeks, 3 months and 1 year: walking, pain, stairs, daily activities.
- **R4.2** On top, a summary: "Of 23 similar patients here, 18 walked with a stick or better by 6 weeks."

### CH-15.R5 Who sees it [P5.1, P5.1b]
- **R5.1** THE SYSTEM SHALL give doctor B an English panel (`similarPanel`, served by CH-10) and the patient a
  view in her language whose Play button speaks fixed phrases (C10).
- **R5.2** WHERE `P5_PATIENT_VIEW=summary` THE SYSTEM SHALL show the patient the summary only.
- **R5.3** WHEN her record has not been matched before THE SYSTEM SHALL show and speak a one-time notice,
  take her yes or no by voice or tap, store it (who, how, when), and match only after a yes; she can withdraw (C4).
- **R5.4** WHILE she has not said yes THE SYSTEM SHALL show the doctor no cases, only that her OK is pending
  or was refused.

### CH-15.R6 Labels (C9)
- **R6.1** Every P5 screen SHALL say "Demo data: synthetic patients" (demo cases) and "De-identified · shown only
  for groups of 5 or more".

### CH-15.R7 Synthetic cohort [P5.6]
- **R7.1** The seed SHALL write about 150 TKR cases at Banyan Tree from a seeded pseudo-random generator (same
  rows every run): ages mostly 60–69 and 70+, mostly women, KL III–IV, diabetes ~30 %, hypertension ~50 %,
  progress improving over time with some slow recoveries; all `demo` and consented. It SHALL also write 4 cases
  at City District, so a hospital with too few cases is part of the demo.

## Voice path, fallback and states (C10, C11)

| Step | Voice path | Fallback | States shown |
|---|---|---|---|
| One-time notice | Spoken in her language; she says yes or no (`askYesNo`) | Two big buttons | speaking, listening, processing, heard, unclear, no mic |
| Hear the result | Play speaks the summary and the top 3 cases through fixed phrases | The same text on screen | speaking, sound blocked, no voice for the language |

## Latency budget (C12)

| Interaction | Target | How |
|---|---|---|
| Load the view or panel | ≤ 300 ms | Deterministic, ~150 rows, no LLM; "Loading…" while waiting |

## Success measures

Demo check: Karthik → Amma → Similar → notice → TKR at Banyan Tree with % match, matches/differs, 6-week progress,
demo labels and Tamil speech; City District Hospital shows nothing, with the reason; unit tests prove the k-check.
