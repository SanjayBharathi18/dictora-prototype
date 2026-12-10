---
change: CH-09
title: Accounts, hospitals and the record
status: In progress
priority: Must
owner: Claude (build), user (test)
depends-on: []
constitution: [C4, C5, C7, C9, C10, C13, C14, C18, C19]
---

# CH-09 · Accounts, hospitals and the record — Requirements

## Why

Every patient-first feature (P1–P5) reads one record that belongs to the patient and follows her across
hospitals ([platform.md](../../product/platform.md) §4.0). Today there are no accounts, no hospitals and no
doctors: one clinic comes from env vars and the patient gets a code per visit. This change lays the foundation:
who she is, who her family and doctors are, and her record with its source labels.

## Users and moment

| User | Situation | What they need |
|---|---|---|
| Meenakshi (72, Tamil) | At home, on a cheap Android | Sign in once, hear today's medicines, see her visits in Tamil |
| Karthik (son) | Helping his mother | His own sign-in, her profile, the same reminders |
| Dr Ananya / Dr Vikram | At their hospitals | A demo sign-in, so their visits carry their hospital and name |

## Scope

- **In:**
  - hospitals and doctors (fictional, demo-labelled), and a demo doctor sign-in;
  - phone + OTP with a demo code;
  - accounts and profiles, self-registration, family invite and removal;
  - the patient app shell;
  - the record timeline with source labels and hiding;
  - the visit view with instructions in her language;
  - in-app reminders and check-ins with a demo clock;
  - UI text in 7 languages;
  - an installable manifest;
  - Meenakshi's GP history seed.
- **Out:**
  - sharing with doctor B (CH-10);
  - uploads, recordings and ABHA (CH-11);
  - the assistant (CH-12);
  - real SMS (roadmap).

## Requirements (EARS)

### CH-09.R1 Hospitals and doctors
- **R1.1** THE SYSTEM SHALL keep hospitals and doctors in tables, each flagged `demo`. A default hospital
  (`h-default`) and doctor (`d-default`) are built from the env clinic and doctor at boot.
- **R1.2** Every visit SHALL carry a `hospital_id` (default `h-default`) and an optional `doctor_id`. Existing
  rows SHALL get the default hospital.
- **R1.3** WHERE `DEMO_MODE=on`, a doctor SHALL be able to sign in by picking a demo doctor, shown as "Demo
  sign-in". WHERE `DEMO_MODE=off`, doctor sign-in SHALL answer 404.
- **R1.4** WHILE a doctor is signed in, `/api/config` SHALL return that doctor's hospital and doctor details, new
  visits SHALL carry them, and the queue SHALL list that hospital's visits. With no doctor signed in, everything
  SHALL behave as before (C14).

### CH-09.R2 Phone sign-in
- **R2.1** WHEN she submits a phone number, THE SYSTEM SHALL normalise it to 10 Indian mobile digits and issue a
  6-digit code: hashed, expiring after 5 minutes, allowing 5 tries.
- **R2.2** WHERE `DEMO_MODE=on` (there is no SMS provider), the response SHALL include the code, and the app SHALL
  show it labelled "Demo code" (C9). WHERE `DEMO_MODE=off`, phone sign-in SHALL answer `503 sms_unavailable`.
- **R2.3** WHEN the right code is entered, THE SYSTEM SHALL create the account if it's new, set an httpOnly
  session cookie (SameSite=Lax; Secure when hosted; 30 days), and link as `self` every patient whose phone
  matches.
- **R2.4** IF the code is wrong, expired or out of tries, THEN THE SYSTEM SHALL answer `otp_invalid` or
  `otp_expired` with a hint. Code requests SHALL be rate-limited per phone (3 per 10 minutes) and per client.
- **R2.5** An account with no profile SHALL be able to create one: name, age, sex, language.

### CH-09.R3 Profiles and family (C18)
- **R3.1** Every `/api/me/patients/:pid/*` route SHALL answer 403 unless the session's account has live access to
  that patient.
- **R3.2** WHEN a `self` account invites a phone number with a relation, after a recorded yes (voice or tap) in
  her language, THE SYSTEM SHALL give that phone `family` access, creating its account if needed.
- **R3.3** WHEN she removes a family member, THE SYSTEM SHALL end their access at once. Only `self` SHALL be able
  to invite or remove.
- **R3.4** Each profile SHALL have a language. A family account's own interface language MAY differ.

### CH-09.R4 The record (C19)
- **R4.1** THE SYSTEM SHALL list her record as one timeline, newest first:
  - her confirmed visits at every hospital (date, hospital, doctor, diagnoses, number of medicines);
  - her record items (table created here; CH-11 fills it).
- **R4.2** Every timeline entry SHALL carry exactly one source label from the fixed set in platform.md §4.0. The
  label text SHALL come from one function.
- **R4.3** WHEN she opens a visit, THE SYSTEM SHALL show the doctor's plan (diagnoses, medicines with dose,
  pattern, timing and duration, advice, follow-up) and the instructions in her language, using the existing
  faithful-instructions path (C5). The transcript SHALL show the original and the English.
- **R4.4** WHEN she hides or unhides a visit or item, THE SYSTEM SHALL store it. Hidden entries stay in her own
  timeline, marked "Hidden from doctors you share with".

### CH-09.R5 Reminders and check-ins (H2, H7)
- **R5.1** THE SYSTEM SHALL derive today's doses from the medicines in confirmed visits whose duration covers
  today. Times: pattern 1-0-1 → 08:00, 14:00, 20:00; OD → 08:00; HS → 21:00; SOS → no reminder. It SHALL also
  list follow-ups due within 7 days.
- **R5.2** WHEN she opens the app, THE SYSTEM SHALL show and speak the doses due now (within ±60 minutes) or
  missed today, through fixed phrases in her language. Then it asks "Did you take it?".
- **R5.3** WHEN she answers yes or no (`parseYesNo`, voice or tap), THE SYSTEM SHALL store a check-in with the
  medicine, the due time, the answer and whether it was voice or tap.
- **R5.4** WHERE `DEMO_MODE=on`, a "Demo clock" SHALL let the tester set "now". The server SHALL accept `now` only
  in demo mode.

### CH-09.R6 Patient app shell (C10, C11)
- **R6.1** `/me/` SHALL offer sign-in, profile choice, home (today), record, visit, family and settings
  (language), with very basic UI (A4).
- **R6.2** All interface text SHALL come from `shared/i18n/ui.ts` in the 7 languages.
- **R6.3** Each yes/no step SHALL work by voice and by tap, and show the states listening, heard, unclear and no
  mic.
- **R6.4** The page SHALL ship a web app manifest so it can be added to the home screen (B3).

### CH-09.R7 Seed (P4.10)
- **R7.1** The demo seed SHALL add:
  - Banyan Tree Orthopaedic Hospital (private; PM-JAY orthopaedics, demo) and Dr Vikram Shetty;
  - City District Hospital as the default (public);
  - Meenakshi Sundaram (72 F, ta-IN, phone 9000000021, sulfa allergy, T2DM and HTN), with three confirmed
    visits by Dr Ananya (Aug, Sep, Oct) with notes and Tamil–English transcripts;
  - Karthik (9000000022) with family access.
- **R7.2** The existing seed patients and the Hindi tour SHALL keep working.

## Voice path, fallback and states

| Step | Voice | Fallback | States |
|---|---|---|---|
| "Did you take it?" | Say yes/no in her language (`parseYesNo`) | Two big buttons | listening, heard, unclear, no mic |
| Family consent | Say yes | Tap | same |
| Hear today | Spoken phrases (cloud TTS or browser) | Text | speaking, no voice for this language |

## Latency budget

Sign-in, timeline and today: ≤ 300 ms on the server (no AI). Instructions: existing budget (cached after the
first time).

## Success measures

Karthik signs in with a demo code, opens Amma's profile, switches to Tamil, hears tonight's dose and answers by
voice. The Hindi tour still runs.
