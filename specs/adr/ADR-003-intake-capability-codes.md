---
adr: ADR-003
title: Patient intake is authorised by a per-visit capability code
status: Proposed
date: 2026-12-09
---

# ADR-003 · Per-visit capability code for the intake page

## Context
The intake page (CH-02) runs on the patient's own phone, outside the clinic's staff UI. Dictora has no
accounts (out of scope). The existing share code (`/api/share/:code`) is issued only after confirm and
is meant for take-home instructions; today its response also leaks the internal `visitId`, and
`GET /api/visits/:id` is unauthenticated (see bug backlog).

## Decision
Issue a separate random 10-character base32 **intake code** per waiting visit. The intake API accepts
only this code, returns only clinic name, first name, token and language, and expires when the visit
leaves `waiting`/`in_consultation` or the day ends (IST). Per-code call limits apply. Never return
internal ids to patient-facing pages.

## Consequences
- Patient-facing surfaces have a consistent capability model (intake code, share code).
- Reception can re-issue a code if a link leaks (new code invalidates the old).
- The broader lack of staff auth remains a roadmap item (pilot phase: hospital-hosted + SSO).

## Alternatives
| Option | Why not |
|---|---|
| Reuse the share code | Different lifetime and purpose; share code exists only after confirm |
| Token number in the URL | Guessable; exposes the queue |
| OTP to the patient's phone | SMS needs DLT registration; slow for elders |
