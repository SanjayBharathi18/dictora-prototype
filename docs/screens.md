---
title: Screens
purpose: Screen-by-screen specification with wireframes, the primary action and the voice actions of each screen.
read-when: Building or changing a page under src/.
owns: page list, per-screen content, primary actions, empty/error states
---

# Screens

Every page: header (clinic · OPD · doctor · mode badges · **"Patients speak" language
picker** · earcon toggle · Large text toggle), banner ([design.md](design.md) §5), and one
primary action.

Mode badges: "Demo data", "Live AI" (tooltip "Gemini structures what was said") or
"Rules mode", "Cloud speech" or "Browser mic". The "Patients speak" picker (top right)
sets the patient language for the whole clinic; it does not change the UI language
([voice-flows.md](voice-flows.md) §2.0).

| Page | Path | Who | Primary action |
|---|---|---|---|
| Queue (home) | `/` | Doctor / reception | Start next patient |
| Consultation (Q&A · Diagnosis · Plan · Prescription · Send) | `/consult/?visit=` | Doctor | The mic; then Confirm; then Send on WhatsApp |
| Outputs | `/print/?visit=&doc=rx\|lab\|nursing\|all` | Doctor / staff | Print |
| Patient instructions | Send tab + `/patient/?code=` | Patient | Play |
| Pharmacy | `/pharmacy/` | Pharmacist | Mark dispensed |
| Nursing board | `/nursing/` | Nurse | Mark done |
| Intake kiosk (Tier 2) | `/intake/?visit=` | Patient | Answer by voice |

## 1. Queue (home) `/`

```
┌ Summary (all days) ─────────────────────────────────────────────────────────────────┐
│ [ Waiting 12 ] [ Seen 18 ] [ Avg consult 2:41 ] [ Minutes saved 38 ] [ AI edits 6% ]   │
├───────────────────────────────────────────────────────────────────────────────────────┤
│  ▶ Start judge tour (3 min, no mic needed)      [ + Add patient (voice) ]             │
├─ Previous queue · all days (7 visits over 3 days) ────────────────────────────────────┤
│Date        │Token │ Name             │ Age │ Sex │ Language │ Status       │           │
│Today       │  14  │ Ramesh Kumar  ↺  │ 45  │ M   │ Hindi    │ ● Waiting    │ [ Start ] │
│Today       │  15  │ Lakshmi          │ 62  │ F   │ Tamil    │ ● Waiting    │ [ Start ] │
│Today       │  11  │ Priya Sharma     │ 29  │ F   │ Hinglish │ ✓ Done 2:12  │ [ View ]  │
│3 Nov 2026  │   9  │ Irfan Khan       │ 58  │ M   │ Hindi    │ ✓ Done 3:50  │ [ View ]  │
└────────────┴──────┴──────────────────┴─────┴─────┴──────────┴──────────────┴───────────┘
 ↺ = returning patient · "Projected finish 1:40 pm at current pace"
```

- The table is the **Previous queue**: visits from every day, newest day first, then by token. Today's rows show "Today" in the Date column. The stats cover the same visits.
- New tokens are still per day: the Add dialog proposes the next free token for today.
- **Start** on the next waiting row is the primary button (teal). "Dictora start next" works.
- Stats come from `GET /api/queue`. "Minutes saved" = Σ(baseline 4 min − actual) over done visits, floor 0 (baseline configurable).
- Judge tour button visible when `DEMO_MODE=on`; "Reset demo" in the ⚙ menu.

### 1.1 Add patient dialog (`<dialog>`)

```
┌ Add patient ───────────────────────────────────────────────┐
│ Say: "Token 14, Ramesh Kumar, 45, male, phone 98450 12345" │
│ ┌──────────────────────────────────────────────┐  (🎙)     │
│ │ Quick-add box (Wispr Flow / F2 mic)          │           │
│ └──────────────────────────────────────────────┘           │
│ Token [14] Name [Ramesh Kumar] Age [45] Sex (M)(F)(O)      │
│ Phone [9845012345] ABHA [optional] Language [Hindi ▾]      │
│ ── Returning patient found ─────────────────────────────── │
│ ↺ Ramesh Kumar · 45 M · DT-000041 · last visit 12 Oct      │
│   URTI · Paracetamol, Cetirizine        [ Use this profile ]│
│                                   [ Create new ] [ Add to queue ] │
└────────────────────────────────────────────────────────────┘
```

Language defaults to the header's "Patients speak" setting. Fields fill as the parse
lands (AI-draft violet until edited). Lookup runs when phone
or name+age is filled. "Dictora yes" = use found profile.

## 2. Consultation `/consult/?visit=`

Layout from [design.md](design.md) §9: patient rail · tabs · tab content · mic dock.
Tabs: **Q&A → Diagnosis → Plan → Prescription → Send** (stage ids `consent`/`talk`,
`diagnose`, `plan`, `review`, `done`; state machine in [voice-flows.md](voice-flows.md) §4).
The mic dock shows a chip: "Patient language: Hindi" (Q&A) or "Dictation → English
record" (other tabs). There are no language pills; the language comes from the header.

### 2.1 Q&A — consent gate

- Consent text in the patient language (big), Play (auto once), then mic in answer mode.
- Result: green "Consent given (voice, Hindi, 10:42)" → the conversation view opens after 1 s.
- Secondary: "Patient agreed (tap)", "Patient declined".

### 2.2 Q&A — conversation

```
┌ Q&A — talk with the patient ───────────────── Speaker: (Auto) (Doctor) (Patient) ┐
│ LIVE TRANSCRIPT                         │ CONVERSATION (English)               │
│ बुखार कब से है?                          │ Doctor  Since when is the fever?     │
│   Since when is the fever?              │         बुखार कब से है?               │
│ चार दिन से, रात को ज़्यादा                │ Patient For 4 days, worse at night.  │
│   For 4 days, more at night             │         चार दिन से, रात को ज़्यादा       │
│ Transcribing…                           │ Chief complaint: Fever 4 days [AI draft] │
│ Chips: ⚠ Allergy mentioned: penicillin [Add to profile] · Current med: …        │
│ ▸ Clinical Q&A summary                                                          │
└─────────────────────────────────────────────────────────────────────────────────┘
```

- Left: live transcript, each chunk in the original script with English underneath.
- Right (fills on stop): the conversation as **Doctor / Patient turns in English**, each
  with the original words below; chief complaint; "mentioned" allergies and current
  medicines as chips (allergy → one tap adds it to the profile); a collapsible
  "Clinical Q&A summary" (Q/A rows: edit, delete, original text).
- Speakers are inferred by the LLM; the Auto / Doctor / Patient toggle can force one.
- Pre-filled intake Q&A (Tier 2) appears at the top with an "Intake" label.

### 2.3 Diagnosis (findings + diagnosis)

- **One dictation box** for findings and diagnosis ("BP 140/90, pulse 88, throat
  congested. Acute pharyngitis, rule out strep.").
- Display: two bullet lists.
  - **Findings**: a "Vitals: BP 140/90 · Pulse 88 · …" bullet, then one bullet per exam finding.
  - **Diagnosis**: one bullet per item with a kind chip (Rule out / Differential / Final).
- Click any bullet to edit. Last visit's diagnosis shown greyed in the rail for context
  (never auto-copied).

### 2.4 Plan

- Dictation box + bullets: Investigations 🧪 (→ lab slip), Nursing 💉 (→ nurse board),
  Advice, Follow-up / Referral.
- Medicines said here are filed in Prescription; a note links there.
- Newly filed items show the "→ Section" chip for 4 s.

### 2.5 Prescription

```
┌ Prescription — medicines, read-back, confirm ─ Medicine box ────────── (🎙) ──┐
│ # Medicine            Strength Dose    Freq        Timing   Duration  RB      │
│ 1 PARACETAMOL         650 mg   1 tab   1-0-1 BD    After f. 5 days    ✓       │
│ 2 CETIRIZINE ⚠        10 mg    —       0-0-1 HS    Bedtime  —         ·       │
│   ⚠ Dose not mentioned · ⚠ Duration not mentioned                             │
│ [ ▶ Read back ]                                                               │
│ ▸ Full record summary                                                         │
│ Blocking: Cetirizine — duration missing              [ Confirm & finish ]     │
└───────────────────────────────────────────────────────────────────────────────┘
```

- Medicine dictation box (Wispr Flow or mic) → Rx table. Flags: allergy red, missing
  field amber, sound-alike amber.
- "Dictora delete last" removes the last Rx row with an Undo toast. Revisit: "Repeat last
  Rx" button (secondary) and voice command.
- **Read-back** ([voice-flows.md](voice-flows.md) §7): starts from the button,
  "Dictora read back", or on confirm — not when the tab opens. Yes/no by voice or tap.
- "Full record summary" (collapsible): patient · consent · chief complaint ·
  conversation · vitals & exam · diagnosis · Rx · investigations · nursing · advice ·
  follow-up · referral.
- **Blocking list** above the Confirm button (gates unchanged). Confirm →
  `POST /confirm` → Send tab opens.

### 2.6 Send (enabled only after confirm)

```
┌ ✓ Consultation confirmed · 2 min 41 s ───────────────────────────────────────┐
│ SEND PRESCRIPTION TO THE PATIENT                                             │
│ Mobile +91 [98450 12345]                                                     │
│ [ Send on WhatsApp ] [ Send SMS ] [ Copy message ]                            │
│ ▸ Message preview                                                            │
│ [ 🖨 Print prescription ] [ 🧪 Print lab slip ] [ 💉 Nurse board ] [ Pharmacy ] │
│ PATIENT INSTRUCTIONS (हिन्दी)                                   [ ▶ Play ]   │
│ नमस्ते रमेश जी। PARACETAMOL 650 — 1 गोली, सुबह और रात, खाने के बाद, 5 दिन तक। │
│ [QR] Scan to hear again at home                  [ Next patient → ]          │
└──────────────────────────────────────────────────────────────────────────────┘
```

- Mobile field is prefilled from the patient record; a changed number is saved to it.
- **Send on WhatsApp** opens `https://wa.me/91<number>?text=<message>`; the doctor taps
  Send inside WhatsApp. **Send SMS** opens an `sms:` link. **Copy message** copies it.
  Each is logged as audit `send_rx {channel}`.
- Message (`shared/clinical/share-message.ts`): clinic · doctor, patient + date,
  instructions in the patient's language, English medicine schedule, tests, follow-up,
  a "Listen again" link to the take-home page, and the banner "Doctor-verified record.
  AI-assisted transcription."
- No SMS gateway is integrated (future: server-side SMS / WhatsApp Business API).
- Play speaks the instructions in the patient's language (cloud voice when available).

## 3. Print `/print/`

Specs in [documents.md](documents.md). Opens the print dialog on load if `?auto=1`.
Screen preview shows A5 pages with a "Print / Save as PDF" button.

## 4. Patient take-home `/patient/?code=`

Mobile-first. Big script text, Play button 72 px, token + first name only, hospital
name, "Valid for 30 days". Language switcher if the patient wants another language
(text generated with the template layer).

## 5. Pharmacy `/pharmacy/`

- List of confirmed Rx today, newest first: token · first name · time · items.
- Each card: the A5 Rx content (read-only), **Play for patient** (in patient language),
  "Teach-back done ✓" tick (pharmacist asks the patient to repeat), "Dispensed ✓".
- Auto-refresh every 10 s.

## 6. Nursing board `/nursing/`

- Columns: Pending · Done. Card: token · patient · order (e.g. "Inj. Diclofenac 75 mg
  IM stat") · ordered at · doctor. Button "Done" (and voice: "Dictora done token 14").
- Vitals-recheck tasks have an inline input for the new value (Wispr Flow-friendly).

## 7. Intake kiosk `/intake/` (Tier 2)

- Step 1: big language buttons in their own scripts.
- Steps 2–6: one question per screen in big text + auto-spoken; mic auto-listens 10 s;
  shows recognised text; "Yes, correct" / "Say again".
- End: "Thank you. Please wait for token 14." No medical advice.

## 8. Judge tour overlay

- A small coach-mark card at the bottom-left: step n/9, one sentence explaining what is
  happening and **where voice is used**, "Next" / "Pause" / "Exit tour".
- The scripted voice source drives the mic UI exactly like a live mic (interim text,
  level meter animation, earcons), with a "Demo data" badge visible at all times.
- Steps listed in [demo.md](demo.md) §3.

## 9. Empty and error states

| Case | Shows |
|---|---|
| Empty queue | "No patients yet. Say 'Token 1, name, age, sex' or tap Add patient." + Load demo queue |
| No consent | Mic disabled; banner "Recording off — no consent"; Wispr Flow dictation for doctor notes still works |
| LLM down | "Rules mode" badge; toast once; everything else works |
| Confirm blocked | List of blocking flags as links |
| Print before confirm | Print buttons hidden; "Confirm first" |
