---
change: CH-16
title: The knee journey — journey data, demo steps, end-to-end test, runbook, docs
status: In progress
priority: Must
owner: Claude (build), user (test)
depends-on: [CH-09, CH-10, CH-11, CH-12, CH-13, CH-14, CH-15]
constitution: [C4, C7, C9, C10, C11, C13, C19]
---

# CH-16 · The knee journey — Requirements

## Why

The finale tells one story in ten beats ([platform.md](../../product/platform.md) §5): Meenakshi's right knee,
from her GP's referral to the evening after her knee replacement. CH-09 to CH-15 built the pieces. This change
makes the story run from a reset, adds the demo controls that skip time to after surgery and set the clock to
8 PM, proves the beats in one API test and one browser path, and writes the runbook and the docs the user tests
and presents from. The guided coach-mark tour that was to follow the redesign [A4] is dropped (11 Dec, A9).

## Users and moment

| User | Situation | What they need |
|---|---|---|
| Presenter (team) | Rehearsal or stage, zero keys or keys | A known start state, an "After surgery" step, an 8 PM clock, exact clicks |
| Karthik, Meenakshi | Her app, in Tamil | The real screens; demo controls visibly labelled |
| Dr Vikram | Doctor pages | Her shared record, the planning consult, the inbox |
| Reviewer | Reads the repo | Docs and README that say what exists and how AI is used |

## Scope

- **In:** the journey seed (start state), the After surgery step and its status, the Demo steps box, the journey
  API test, one Playwright spec, the runbook, the docs fold (C13), a strings test over every dictionary, a
  production-like start check.
- **Out:** the coach-mark tour (dropped on 11 Dec, A9); a second scripted consult (design D1); new feature logic.

## Requirements (EARS)

### CH-16.R1 Start state
- **R1.1** WHEN the demo is reset or seeded on an empty database THE SYSTEM SHALL leave Meenakshi with her three
  confirmed GP visits, the X-ray report and old prescription, the two ABHA records, home pincode 560011, no
  saved cover, no visit at Banyan Tree, and the P5 notice unanswered.
- **R1.2** THE SYSTEM SHALL run the journey seed last among the feature seeds; it deletes only its own rows, so
  it can run again.

### CH-16.R2 The "After surgery" step
- **R2.1** WHEN `POST /api/demo/journey/after-surgery` is called in demo mode THE SYSTEM SHALL add Dr Vikram's
  discharge visit after a right TKR at Banyan Tree, 7 days ago, with the discharge prescription and advice of
  contracts.md, confirmed, with a token from 501.
- **R2.2** IF none of her confirmed Banyan Tree visits plans a TKR THEN THE SYSTEM SHALL also add his planning
  visit ("Right total knee replacement" in the plan, a short Tamil–English transcript), 20 days ago,
  confirmed, with a token from 501.
- **R2.3** WHEN her confirmed Banyan Tree visits are dated after the planning date (the live consult of beat 4)
  THE SYSTEM SHALL move them back to that date (token from 501, times by whole days), so the record reads in
  order.
- **R2.4** THE SYSTEM SHALL label every visit it adds or moves "Demo: time skipped to after surgery": an audit
  event per visit, the step's reply, `GET /api/demo/journey` and the Demo steps box. The hospital's Demo label
  stays on each visit (C9).
- **R2.5** WHEN the step is called again THE SYSTEM SHALL change nothing and answer with the same visits.
- **R2.6** IF demo mode is off THEN THE SYSTEM SHALL answer 404; IF the deployment is hosted and `x-demo-admin`
  does not match `DEMO_ADMIN_CODE` THEN 403 `admin_only` (the reset rule).
- **R2.7** IF Meenakshi, Banyan Tree or Dr Vikram is missing THEN THE SYSTEM SHALL answer 409
  `demo_patient_missing` and say to reset the demo data.

### CH-16.R3 The Demo steps box
- **R3.1** WHILE demo mode is on THE SYSTEM SHALL show a "Demo steps" box on the patient app home, labelled as
  demo controls, in the app language (7 languages, good Tamil).
- **R3.2** The box SHALL offer "After surgery" (on Meenakshi's profile; hosted, it asks for the admin code),
  "Set the demo clock to 8 PM" (the home's demo clock; today's due doses are then said), and a link to the
  runbook.
- **R3.3** WHEN After surgery is done THE SYSTEM SHALL show the label with both visit dates, also after a
  reload; a failure shows its message and the button stays usable (C11).
- **R3.4** WHILE demo mode is off THE SYSTEM SHALL show no box and load none of its code.

### CH-16.R4 The journey as one API test
- **R4.1** THE SYSTEM SHALL have `server/journey.test.ts`: zero keys, beats 1–10 in order on one app instance,
  then share revoke → 403 and the Hindi tour (the tour part dropped on 11 Dec, A9).
- **R4.2** Beat 7 SHALL show the blood-thinner question answered from the seeded discharge visit with its
  source, and the forwarded question → Dr Vikram's inbox → his reply → she sees it; beat 8 the education
  opt-in and an emergency phrase (fixed 108 reply, an alert); beat 10 the 8 PM check-in in his "since last
  visit".

### CH-16.R5 One browser path
- **R5.1** THE SYSTEM SHALL have one Playwright spec: patient sign-in with the demo code → Amma → record → visit
  → instructions → home "Did you take it?" answered by tap; `npm run test:e2e` runs it against its own zero-key
  server, on any OS, and is not part of `npm test`.

### CH-16.R6 Runbook, docs and strings
- **R6.1** THE SYSTEM SHALL have `specs/quality/knee-journey-runbook.md`: setup and reset; the ten beats as exact
  clicks and words for Karthik (9000000022), Meenakshi (9000000021) and Dr Vikram; zero keys versus keys; where
  she answers the P5 notice; known gaps.
- **R6.2** The facts of CH-09 to CH-15 SHALL be folded into the docs that own them (C13): system.md, screens.md,
  demo.md, ai-pipeline.md, voice-flows.md, README.md, .env.example, codebase-map.md, the specs/README.md board.
- **R6.3** A test SHALL check that every key of every dictionary has all 7 languages and that every full key
  the patient app names exists.

### CH-16.R7 Runs where it ships
- **R7.1** Every runtime file the journey needs SHALL live under `server/`, `shared/`, `prompts/runtime/` or
  `dist/` (the Dockerfile's copy list), checked by a production-like start with production packages only.

## Voice path, fallback and states (C10, C11)

| Step | Voice path | Fallback | States shown |
|---|---|---|---|
| After surgery, 8 PM clock | none: presenter controls | tap | idle, working, done + label, error |
| Her answers in the beats | each feature's own (askYesNo, mic) | tap or typing | as each feature |

## Success measures
- From a reset, the runbook's ten beats run with zero keys; the journey test is green; the e2e spec passes
  where Chromium installs.
