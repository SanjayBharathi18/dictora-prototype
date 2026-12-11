---
title: Field validation protocol
purpose: A 2-day, low-cost usability study with real people (elders, doctors, a pharmacist) to produce honest evidence for the finale.
read-when: Planning 10–12 Dec sessions; building the evidence slide.
owns: study protocol, consent script, metrics, data sheet, evidence-slide format
---

# Field validation protocol (10–12 Dec)

The organizers' own method ends with "try it with a few real users; check they can finish the task unaided" ([docs/brief.md](../../docs/brief.md)). This protocol produces that evidence in about 6 hours of total effort.

## 0. Ethics and safety (read first)

- These are **usability sessions with volunteers using made-up symptoms**. No real patient data, and no real clinical decisions. Doctors role-play; they do **not** use Dictora on actual patients.
- Use the demo seed clinic and fictional names. Volunteers may use their own voice, but **audio is never stored** by Dictora. Do not record video unless the volunteer agrees on camera (script below).
- Anyone can stop at any time. Thank them with something small (sweets, chai, merch).

**Consent script** (read aloud in the volunteer's language):

> "We are students testing an app that helps doctors and patients talk in their own language. You will pretend to be a patient with a made-up problem. The app does not store your voice. We will write down how long it takes and what was hard. May we also take a short video of your opinion for our presentation? You can say no and still help us."

## 1. Who

| Group | Count | Profile | Where to find |
|---|---|---|---|
| Elders (intake) | 5 | Age 50+, prefer Tamil, Kannada or Hindi, read little or no English | Family, neighbours, a temple or community hall, a pharmacy queue (ask the owner) |
| Doctors | 2 | Any OPD doctor (GP, family physician, college health centre) | Family, college alumni, the doctor at your local clinic |
| Pharmacist | 1 | Retail or hospital pharmacist | The pharmacy near campus or home |

## 2. Tasks and measures

### 2.1 Elders: voice intake (needs CH-02; before it exists, test the consent + Q&A tab with the in-app mic)

1. Hand over a mid-range Android phone on mobile data, already on the intake QR page.
2. Say only: "Please answer the questions the phone asks you." **Do not help** unless they are stuck for 30 s; that counts as an assist.
3. Script for the volunteer, on a card in their language: "You have had fever and a cough for 3 days. You take a sugar tablet. You are allergic to penicillin."

| Measure | How |
|---|---|
| Finished unaided (yes/no); number of assists | Observer tally |
| Time to finish (s) | Stopwatch from first question to "Thank you" |
| Retries ("Again" taps) per question | Observer tally |
| Accuracy: did the English summary capture fever, cough, 3 days, sugar tablet, penicillin? (0–5) | Compare with the card |
| Ease (1–5 smileys) + one sentence in their words | Ask after |

### 2.2 Doctors: consultation

1. A 5-minute walk through Dictora, shown by a teammate.
2. Two mock consults: a teammate plays the patient from scripts A and B (Hindi/English, Tamil/English). The doctor uses Dictora: consent → Q&A → Diagnosis → Plan → Prescription → read-back → confirm.
3. One mock consult the old way (pen and paper prescription) with script C.

| Measure | How |
|---|---|
| Time from "patient sits" to final Rx (Dictora vs paper) | Stopwatch |
| Rx completeness: dose, frequency, duration present per row | Count on output |
| Corrections needed (edits before confirm) | Count, or audit log `% AI fields edited` |
| "Would you use this in your OPD tomorrow?" (1–5) and "What would stop you?" | Ask after |
| One quote + optional 15-second clip | With consent |

### 2.3 Pharmacist: handoff

Show 3 Dictora A5 prescriptions and 3 handwritten ones (written by teammates, same content). Ask: "Which ones would you call the doctor about, and why?" Measure the number of clarification questions for each.

## 3. Data sheet (one row per session)

| Date | Group | Lang | Device/network | Finished unaided | Assists | Time (s) | Retries | Accuracy | Ease 1–5 | Quote | Clip ok? |
|---|---|---|---|---|---|---|---|---|---|---|---|

Keep the sheet in the private notes folder. Log every bug you see as `BUG-nnn` in [bug-backlog.md](../discovery/bug-backlog.md) with "Found: field session".

## 4. The evidence slide

> **We tested Dictora with real people (10–12 Dec)**
> - **5 of 5** elders (50+, Tamil/Kannada/Hindi) finished voice intake **unaided**, median **2 min 10 s** *(example numbers; use yours)*
> - Doctors: Rx in **1:40 vs 3:05** on paper; **100%** of rows had dose, frequency and duration
> - Pharmacist: **0 vs 4** questions for the doctor
> - *"Faster than my pad, and the patient actually understands."* — GP, Chennai *(use a real quote)*

Report honestly: small numbers, real quotes. If something failed, say what you changed. Judges reward learning.
