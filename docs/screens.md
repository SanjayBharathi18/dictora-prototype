---
title: Screens
purpose: Screen-by-screen specification with wireframes, the primary action and the voice actions of each screen.
read-when: Building or changing a page under src/.
owns: page list, per-screen content, primary actions, empty/error states
---

# Screens

Every page: header (clinic · OPD · doctor · mode badges · **"Patients speak" language
picker** · earcon toggle · Large text toggle), banner ([design.md](design.md) §5), and one
primary action. The doctor pages' header links to Queue, Pharmacy, Nursing and **Shared record** (`/record/`);
a signed-in doctor also gets **Inbox** with the count of open items (CH-12). In demo mode it has the
**Demo sign-in** picker. When it does not fit one row (1280 px with the demo picker) it wraps to a second row,
so the badges stay on screen (BUG-128).

Mode badges: "Demo data", "Live AI" (tooltip "Gemini structures what was said"),
"Rules mode" or "Scripted", "Cloud speech" or "Browser mic". The "Patients speak" picker
(top right) sets the patient language for the whole clinic; it does not change the UI
language ([voice-flows.md](voice-flows.md) §2.0).

Every page shows a card instead of a blank page when it can't start: "Can't reach
Dictora" with a Retry button (server down, venue Wi-Fi login), or "This page couldn't
open" (`src/lib/boot.ts`). A failure with no message of its own shows a toast (§9).

| Page | Path | Who | Primary action |
|---|---|---|---|
| Queue (home) | `/` | Doctor / reception | Start next patient |
| Consultation (Q&A · Diagnosis · Plan · Prescription · Send) | `/consult/?visit=` | Doctor | The mic; then Confirm; then Send on WhatsApp |
| Outputs | `/print/?visit=&doc=rx\|lab\|nursing\|patient\|all` | Doctor / staff | Print |
| Patient instructions | Send tab + `/patient/?code=` | Patient | Play |
| Pharmacy | `/pharmacy/` | Pharmacist | Mark dispensed |
| Nursing board | `/nursing/` | Nurse | Mark done |
| Intake kiosk (Tier 2, not built) | `/intake/?token=` | Patient | Answer by voice |
| Patient app (CH-09 on) | `/me/#/<view>` | Patient, her family | Today's doses: "Did you take it?" (§10) |
| Shared record | `/record/` (`?t=` from her QR) | The next doctor | Ask her to share, then read the brief (§11) |
| Doctor inbox | `/inbox/` | Signed-in doctor | Reply, after the preview (§12) |

`doc=all` prints every sheet the visit has, one per page; an unknown `doc` prints the Rx
(BUG-053; sheets in [documents.md](documents.md)).

## 1. Queue (home) `/`

```
┌ The doctor talks. Dictora writes. The patient understands. ─────────────────────────┐
│  ▶ Start judge tour (3 min, no mic needed)      [ + Add patient by voice ]            │
├─ Today ───────────────────────────────────────────────────────────────────────────────┤
│ [ Waiting 2 ] [ Seen today 1 ] [ Avg consultation (min:s) 2:41 ]                      │
│ [ Saved today vs 4-min baseline 1 min ] [ AI fields edited by doctor 6% ]             │
├─ Previous queue · all days (7 visits over 3 days) ──── At current pace the queue clears by 1:40 pm ┤
│Date        │Token │ Patient                      │ Age │ Sex │ Language │ Status            │           │
│Today       │  14  │ Ramesh Kumar  ↺ Returning    │ 45  │ M   │ Hindi    │ ◷ Waiting         │ [ Start ] │
│Today       │  15  │ Lakshmi   Allergy: penicillin│ 62  │ F   │ Tamil    │ ◷ Waiting         │ [ Start ] │
│Today       │  11  │ Priya Sharma                 │ 29  │ F   │ Hindi    │ ✓ Done · 2:12     │ [ View ]  │
│3 Nov 2026  │   9  │ Irfan Khan                   │ 58  │ M   │ Hindi    │ No-show           │           │
└────────────┴──────┴──────────────────────────────┴─────┴─────┴──────────┴───────────────────┴───────────┘
```

- The table is the **Previous queue**: visits from every day, newest day first, then by token. Today's rows show "Today" in the Date column. It lists at most the latest 500 visits: the header says "· all days (N visits over D days)", or "· latest N visits over D days (of T)" when there are more (BUG-101).
- The stats are for **today only** (`GET /api/queue`, definitions in [system.md](system.md) §3). "Wispr Flow dictations" is counted by the server but not shown.
- New tokens are still per day: the Add dialog proposes the next free token for today.
- A visit still waiting on an earlier day becomes **No-show** (no button: add the patient to today's queue instead). In consultation → **Resume**; waiting → **Start** (the next waiting row is the primary, teal button); done → **View**.
- There are no voice commands on the queue page; "Dictora start next" works inside a consultation.
- Judge tour button visible only when `DEMO_MODE=on`. A double click starts one tour. The queue page never resumes a tour by itself; coming back to it mid-tour ends the tour.
- "Reset demo data" shows when `DEMO_MODE=on` on a local run. On the hosted link it is hidden unless the page is opened with `?admin=1`, and it asks for the admin code.

### 1.1 Add patient dialog (`<dialog>`)

```
┌ Add patient ─────────────────────────────────────────────────── ✕ ┐
│ Say: "Token 14, Ramesh Kumar, 45, male, phone 98450 12345, Hindi" │
│ ┌──────────────────────────────────────────────┐  [ 🎙 Speak ]    │
│ │ Quick-add box (Wispr Flow / F2 mic)          │                  │
│ └──────────────────────────────────────────────┘                  │
│ Token [14] Name [Ramesh Kumar] Age [45] Sex [Male ▾]              │
│ Phone [9845012345] ABHA (optional) [ ] Language [Hindi ▾]         │
│ ── Returning patient found ────────────────────────────────────── │
│ Ramesh Kumar · 45 M · DT-000041 · Hindi                           │
│   Last visit 12 Oct: URTI · Paracetamol, Cetirizine [ Use this profile ] │
│                                         [ Cancel ] [ Add to queue ] │
└────────────────────────────────────────────────────────────────────┘
```

- Language defaults to the header's "Patients speak" setting. The quick-add box takes
  English or Devanagari ("टोकन 15, सुनीता देवी, 42 साल, महिला"); rules: [ai-pipeline.md](ai-pipeline.md) §6.
- The rules fill the fields at once; in live mode the server's answer may fill more. Filled
  fields get a violet edge until edited. A field the user has typed in is never
  overwritten by a later voice result. A toast repeats what was heard ("· via Wispr Flow"
  for a burst).
- **Speak** (or `F2`) listens once: 12 s on cloud speech, 10 s on the browser mic; nothing
  heard → "Didn't hear anything — tap Speak and try again." Cloud speech failing moves this
  page to the browser mic too ("… switched to the browser mic. Tap Speak again."). A mic
  that does not start says why in a toast (insecure page, blocked, no mic, busy;
  [voice-flows.md](voice-flows.md) §11).
- Lookup runs when the phone (10 digits), ABHA (14) or a name of 3+ letters is there.
  Matches show as cards with **Use this profile**. A single match on the same phone is
  chosen by itself. No match → "New patient — a new record will be created." There is no
  "Create new" button and no voice command in this dialog.
- `Enter` in any field or **Add to queue** adds the patient ("Token and name are needed…"
  if either is missing). ✕ and **Cancel** close the dialog without checking anything.
- The same token for the same patient today opens their existing visit; a token another
  patient has today is refused ("Token 14 is already used today.").

## 2. Consultation `/consult/?visit=`

Layout from [design.md](design.md) §9: patient rail · tabs · tab content · mic dock.
Tabs: **Q&A → Diagnosis → Plan → Prescription → Send** (stage ids `consent`/`talk`,
`diagnose`, `plan`, `review`, `done`; state machine in [voice-flows.md](voice-flows.md) §4).
The mic dock shows a chip: "Patient language: Hindi" (Q&A) or "Dictation → English
record" (other tabs). There are no language pills; the language comes from the header.

### 2.1 Q&A — consent gate

- Consent text in the patient language (big) with the English below. **Play & listen for
  answer** speaks it and then listens in answer mode; nothing plays by itself (the judge
  tour asks on its own). Flow and timings: [voice-flows.md](voice-flows.md) §8.
- Result: green "Consent given (voice, Hindi, 10:42) — “haan”" → the conversation view
  opens after 0.9 s. Declined → red chip, and the Diagnosis tab opens after 0.9 s.
- Secondary: "Patient agreed (tap)", "Patient declined". After a decision the first
  button reads "Ask again".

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

- Left: live transcript, each chunk in the original script with English underneath. It
  survives a reload. A Conversation box takes typed or Wispr Flow text ("Dr: …",
  "Pt: …"), and **Write it up now** writes up the new lines without stopping the mic.
- Right (fills on stop): the conversation as **Doctor / Patient turns in English**, each
  with the original words below; chief complaint; "mentioned" allergies and current
  medicines as chips (allergy → one tap adds it to the profile); a collapsible
  "Clinical Q&A summary" (Q/A rows: delete only; the original words are not shown there).
- Speakers are inferred by the LLM; the Auto / Doctor / Patient toggle can force one, and
  holding `Shift` while the mic is open marks the patient.
- Pre-filled intake Q&A (Tier 2) is not built; only the "Intake" provenance label exists.

### 2.3 Diagnosis (findings + diagnosis)

- **One dictation box** for findings and diagnosis ("BP 140/90, pulse 88, throat
  congested. Acute pharyngitis, rule out strep.").
- Display: two bullet lists.
  - **Findings**: a "Vitals: BP 140/90 · Pulse 88 · …" bullet, then one bullet per exam finding.
  - **Diagnosis**: one bullet per item with a kind chip (Rule out / Differential / Final).
- Click a diagnosis bullet to edit it. Exam findings (like Plan and Q&A items) can be
  deleted, not edited: delete and dictate again. Last visit's diagnosis shown greyed in
  the rail for context (never auto-copied).

### 2.4 Plan

- Dictation box + bullets: Investigations 🧪 (→ lab slip), Nursing 💉 (→ nurse board),
  Advice, Follow-up / Referral.
- Medicines said here are filed in Prescription; a note links there.
- After each dictation a toast says where things went ("Filed under Investigations ·
  Advice") with Undo, and the new items are highlighted. There is no "→ Section" chip.

### 2.5 Prescription

```
┌ Prescription — medicines, read-back, confirm ─ Medicine box ────────── (🎙) ──────────┐
│ # Medicine      Strength Dose   When (M-A-N) Food     Duration  Read back             │
│ 1 PARACETAMOL   650 mg   1 tab  1-0-1 BD     After f. 5 days    ✓                     │
│ 2 CETIRIZINE ⚠  10 mg    —      0-0-1 HS     Bedtime  —         ·                     │
│   ⚠ Dose not mentioned [Add] [As directed] · ⚠ Duration not mentioned [Add] [As directed] │
│ 3 VITAMIN D3 ⚠  60000    —      WEEKLY       —        4 weeks   ·                     │
│   ⚠ Not in our list — confirm the name or keep as said [Keep as said]                 │
│ 2 medicine(s) not read back yet.  [ ▶ Read back (Dictora read back) ] [ Skip (logged) ] │
│ ▸ Full record summary                                                                 │
│ Needs your check before confirming (5)                                                │
│   ⚠ CETIRIZINE: Dose not mentioned · ⚠ VITAMIN D3: Not in our list — … · …            │
│ [ ✓ Confirm prescription  (say “Dictora confirm” · Ctrl+Enter) ]                      │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

- Medicine dictation box (Wispr Flow or mic) → Rx table. Click a cell to edit it: Enter
  or leaving the field saves, Esc cancels. While a cell is open, a click on another cell
  saves the edit and opens that cell (BUG-122). A change drops the row's draft marker and
  makes the row pending read-back again.
- Screen-reader names (BUG-059): a cell button reads "<Field> for <MEDICINE>: <value or
  empty>. Edit" (e.g. "Dose for CETIRIZINE: empty. Edit"). Every × button names its item
  ("Remove PARACETAMOL", "Remove diagnosis: …"), cut at 60 characters.
- Flags on a row ([ai-pipeline.md](ai-pipeline.md) §4):
  - allergy, red, with Remove and Override. Override asks for the reason in a dialog
    ("Override the allergy warning?", at least 3 characters; Cancel or Esc keeps the
    flag; [design.md](design.md) §5 Ask dialog);
  - missing field, amber, with Add and As directed;
  - not in the hospital list, amber: "Not in our list — confirm the name or keep as said",
    with "Did you say X?" (when there is a close match) and "Keep as said". It **blocks
    confirm** until one is chosen or the name is changed;
  - sound-alike, amber, with "Yes, X" / "Change to Y"; unusual strength and duplicate,
    amber. These three are warnings only.
- "Dictora delete last" on this tab removes the newest Rx row ("Deleted: …" with Undo);
  on other tabs it removes that tab's newest item ([voice-flows.md](voice-flows.md) §5.2).
- Revisit: the patient rail has **Read out** (speaks the last visit) and **Repeat Rx**
  (copies the last Rx rows as drafts, each read back again); both also by voice.
- **Read-back** ([voice-flows.md](voice-flows.md) §7): starts from the button,
  "Dictora read back", or on confirm — not when the tab opens. Yes/no by voice or a tap
  on ✓ Correct / Change. "Skip (logged)" skips the rows present now.
- "Full record summary" (collapsible, each section with Edit until confirmed): Patient
  (with a "Consent ✓" or "No consent" chip) · History (C/O): chief complaint and Q&A ·
  Examination (O/E): vitals and findings · Diagnosis · Tests · Nursing · Advice ·
  Follow-up. The conversation turns and the referral are not in it.
- **Blocking list** "Needs your check before confirming (N)" above the Confirm button.
  Each item is a link: to the row, to the read-back, or to Diagnosis for an empty note.
  The Confirm button is always enabled; on click:
  - an empty note → "Nothing to confirm yet. Dictate the diagnosis, the plan or the
    medicines first.";
  - only read-back left → the read-back runs, then confirm goes on if it passed;
  - anything else → "N item(s) need your check before confirming." (also spoken);
  - the note changed in another tab since this page last saw it → the page reloads that
    version and says "The note was changed in another tab. Check the latest version, then
    confirm again." Nothing is confirmed unseen;
  - passed → `POST /confirm` → the Send tab opens and the note is read-only. Only the
    Prescription and Send tabs stay open; the draft tags disappear.

### 2.6 Send (enabled only after confirm)

```
┌ ✓ Prescription confirmed · 2 min 41 s ───────────────────────────────────────────────┐
│ [ 🖨 Print prescription ] [ 🧪 Print lab slip ] [ 💉 Sent to nurse board ✓ ] [ Pharmacy view ] │
│ SEND PRESCRIPTION TO THE PATIENT                                                     │
│ Mobile +91 [98450 12345]                                                             │
│ [ Send on WhatsApp ] [ Send SMS ] [ Copy message ]                                    │
│ ▸ Message preview                                                                    │
│ PATIENT INSTRUCTIONS · हिन्दी                                 [ ▶ Play for patient ]  │
│ नमस्ते रमेश जी। PARACETAMOL 650 — 1 गोली, सुबह और रात, खाने के बाद, 5 दिन तक।         │
│ [QR] Scan to hear again at home                          [ Next patient → ]          │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

- Print lab slip shows only when there are tests; the nurse-board link only when there
  are nursing orders.
- Mobile field is prefilled from the patient record; a changed number is saved to it.
  What the doctor types survives the screen's updates.
- **Send on WhatsApp** and **Send SMS** need a 10-digit mobile number (else the toast
  "Enter the patient's 10-digit mobile number."). Both copy the message first, then open
  the app (BUG-054). WhatsApp opens `https://wa.me/91<number>?text=<message>` in a new
  tab; the doctor taps Send inside WhatsApp. SMS opens `sms:+91<number>?body=<message>`;
  iPhone and iPad read the body after "&", so there it is `&body=` (`sendLink()` in
  `shared/clinical/share-message.ts`). With no clipboard (plain http on a network address)
  the copy fails quietly and the app still opens.
- A green line under the buttons says what happened: "WhatsApp opened for +91 <number>
  with the prescription — tap Send there. If the message is missing or cut short, paste
  it: it is copied." or "SMS app asked to open for +91 <number>. If nothing opened, paste
  the copied message into any app." When the copy failed, the paste hints are left out.
- **Copy message** copies it: "Message copied — paste it into any chat app."; if that
  fails, the toast "Could not copy. Select the message preview and copy it."
- All three are logged as audit `send_rx {channel}`; Copy only when the copy worked
  (BUG-053).
- The instructions load when the tab opens; if they fail, the card says why with **Retry**.
- The QR and the message link use the share link: the public URL when hosted, else the
  address this page was opened with ([system.md](system.md) §6 `PUBLIC_URL`). When that
  address points at this computer (localhost, 127.x), a warning chip says "This QR only
  works on this computer. Open Dictora by its network address (or set PUBLIC_URL) so a
  phone can scan it."
- Message (`shared/clinical/share-message.ts`): clinic · doctor, patient + date,
  instructions in the patient's language, English medicine schedule, tests, follow-up,
  a "Listen again" link to the take-home page, and the banner "Doctor-verified record.
  AI-assisted transcription."
- No SMS gateway is integrated (future: server-side SMS / WhatsApp Business API).
- Play speaks the instructions in the patient's language (cloud voice when available).

## 3. Print `/print/`

Specs in [documents.md](documents.md). Opens the print dialog on load if `?auto=1`.
Screen preview shows A5 pages with a "Print / Save as PDF" button and a switch between
the documents this visit has (Prescription; Lab / scan slip if tests; Nursing orders if
nursing orders; Patient sheet once confirmed; "All" when there are two or more).
Printing is audited (`print`). Each document sets its own page title, which names the
saved PDF (`RX-…`, `LAB-…`, `NUR-…`, `RX-… patient sheet`, `RX-… all sheets`).

## 4. Patient take-home `/patient/?code=`

Mobile-first. Big script text, Play button 72 px, token + first name only, hospital
name, "Valid for 30 days". A language switcher shows the other languages; the text for a
new language comes from the same instructions pipeline ([ai-pipeline.md](ai-pipeline.md)
§7) and is cached. If the phone blocks the sound: "The phone blocked the sound — tap Play
again." If it has no voice for the language, the page asks the patient to read the text
or ask the pharmacist. An unknown code or a link older than 30 days shows the server's
message.

## 5. Pharmacy `/pharmacy/`

- List of today's confirmed Rx, newest first: token · patient's full name · age ·
  language · confirm time · allergies · items.
- Each card: the Rx lines (read-only), **Play for patient (<language>)**, **Print**,
  **Patient repeated dosage ✓** (teach-back: the pharmacist asks the patient to repeat),
  **Mark dispensed**. A marked step becomes a "Teach-back done" / "Dispensed" chip.
- Auto-refresh every 10 s. If the server can't be reached, one toast says "Can't reach
  Dictora. The board refreshes by itself when it is back." and "Back online — the board is
  up to date." when it is.

## 6. Nursing board `/nursing/`

- Columns: Pending · Done ("No pending orders." / "Nothing done yet today."). Card:
  token · patient · age, sex, allergies · order (e.g. "Inj. Diclofenac 75 mg IM stat").
  Button **Done** marks it done by "Sister on duty"; a done card shows who and when.
- No doctor name on the card, no voice command and no inline vitals input yet.
- Auto-refresh every 10 s, with the same toasts as the pharmacy.

## 7. Intake kiosk `/intake/` (Tier 2, not built)

- Step 1: big language buttons in their own scripts.
- Steps 2–6: one question per screen in big text + auto-spoken; mic auto-listens 10 s;
  shows recognised text; "Yes, correct" / "Say again".
- End: "Thank you. Please wait for token 14." No medical advice.

## 8. Judge tour overlay

- A small coach-mark card at the bottom-left: "Judge tour · step n of 9", one sentence
  explaining what is happening and **where voice is used**, a progress bar, **Pause** /
  **Resume** and **Exit tour**. There is no Next button: the tour moves on by itself.
- While the tour plays, the rest of the page is locked (inert) and the keyboard shortcuts
  do nothing, so a stray click can't break it. The lock ends when the tour ends.
- While the card shows, toasts move to the top centre so they don't cover it (BUG-057).
  At ≤ 1180 px wide or ≤ 820 px tall the card is narrower (360 px). Below 1180 px the
  consult panels get extra bottom padding, so rows scroll clear of the card and the mic dock.
- If a step fails, the card says "Judge tour · stopped" with the reason and "You can carry
  on by hand, or start the tour again from the queue." It never claims "complete".
- The scripted voice source drives the mic UI exactly like a live mic (interim text,
  level meter animation, earcons), with a "Demo data" badge visible at all times.
- Steps listed in [demo.md](demo.md) §3.

## 9. Empty and error states

| Case | Shows |
|---|---|
| Empty queue | "No patients yet. Tap “Add patient by voice” and say the token, name, age and sex." |
| Page can't start | "Can't reach Dictora" + Retry, or "This page couldn't open" (top of this file) |
| No consent | Q&A mic refuses ("Consent first…") and opens the consent card; a declined patient's Q&A dock is blocked. The in-app mic, Wispr Flow and typing still work for the doctor's own dictation. No banner |
| LLM down | Rules result kept; the toast adds " (Rules mode)" and "AI unavailable — used quick rules" on every dictation it affects; items carry "Rules draft". The header badge does not change |
| Note not saved | Patient card: "Not saved yet — retrying. Keep this page open." (retries 1 s, then up to 8 s apart), or "Not saved: <reason>" when the server refused the change (the next edit tries again). A hidden tab saves at once; a closing page sends one last save (notes over ~63 KB can't go in that last save) |
| Note changed in another tab | Three-way merge by item: changes on both sides are kept; where both changed the same item, the other tab's version wins and a toast says "N item(s) were also changed in another tab. Kept that version — please check them." |
| Confirmed in another tab | The page turns read-only: "This consultation was confirmed in another tab. Showing the confirmed record." |
| Edit on a confirmed note | "This consultation is confirmed, so the record can't change." A dictation still in flight is not filed |
| Confirm blocked | List of blocking items as links (§2.5) |
| Print before confirm | Print buttons hidden; "Confirm the consultation first, then print." |
| Any other failure without its own message | Toast with the server's message and hint, or "Something went wrong. Try again."; the same message at most once every 4 s; a cancel stays quiet |

## 10. Patient app `/me/` (CH-09; features CH-10 to CH-15)

Phone first and installable (`me.webmanifest`). One page, hash-routed (`#/<view>?a=b`), every view in the
account's app language (7 languages; Settings → "Language of the app, for me") and spoken in her language (the
profile's). Every line of her record carries one source label (C19) and a **Demo** chip on demo data; clinical
views show the banner. Strings live in `shared/i18n/ui/` (`me.*`, then one prefix per feature).

| View | What she sees and does |
|---|---|
| Sign-in | "Mobile number" → **Get code** → "6-digit code" → **Sign in**. Demo mode shows and fills the "Demo code" (no SMS) and lists the demo numbers (9000000021 Meenakshi, 9000000022 Karthik) |
| Profiles | "Whose record?": her own and those shared with her as family; "Create my profile". One profile opens at once |
| `#/home` | "Medicines for {name} today": each dose due with **Taken** / **Not taken** / **Not sure**; the spoken round "Did you take it?" (her yes or no by voice, else a tap; once a day); "Coming up" follow-ups; the tiles below. "Dr X replied" under the title while a doctor's reply is unseen (to `#/talk`). Demo mode: the **Demo steps** box (CH-16: After surgery on Meenakshi's profile, "Set the demo clock to 8 PM", the runbook) |
| `#/record`, `#/visit?id=` | "My record": visits at every hospital and her record items, newest first, each with its label; a visit's plan, transcript (original and English) and "Instructions in your language" (Play). She may hide a visit or item from doctors she shares with |
| `#/family`, `#/settings` | Family invites (her recorded yes first; only she invites or removes); app language, her language |
| `#/share` (CH-10) | **Show my code**: QR, 6-digit code, "Valid until". A doctor's claim is asked once in her language (spoken yes or a tap); active shares with **Stop sharing** and "Who opened it"; past shares; hidden visits stay hidden |
| `#/upload` (CH-11) | **Add a report**: take a photo or choose a photo or PDF → reading with AI → read, "Not read: AI reading needs a key", or failed (Try again). "Try a demo file", ABHA (demo), her uploads; `#/upload?item=` opens one item (label, lines with page, file, transcript, Hide) |
| `#/record-visit` (CH-11) | **Record a visit**: "The doctor said yes" (tap) → her yes → recording (level, live text, "N lines saved") → Stop → a summary (with a key) or the transcript. No mic: the reason and a typed-line box |
| `#/talk` (CH-12) | **Ask about my medicines** ("Talk to my prescription"): her doctors' new replies first ("Dr X replied", said once), the daily "How is your knee today? Better, same or worse?" (three taps or the mic), the ask box (big mic in her language, or type; Wispr Flow works), then the thread, oldest first. Chips: green "From your record" with source labels and "Rules mode" when not live; red emergency reply with **Call 108** (and 14416 for self-harm); amber "Sent to Dr X" with the quoted lines; blue "General information · not from your doctor" with the MedlinePlus credit and "saved copy"; grey Demo on the seeded rows. A general question asks "Search trusted health sites?" (**Yes, search** / **No**) first; nothing found offers **Send to my doctor**. Each answer has Play. States: idle, listening, "Thinking…", heard, unclear, no mic, sending, error with Retry |
| `#/nearby` (CH-14) | **My medicines nearby**: home pincode (typed, or said and read back digit by digit), a prescription with its label, the PM-JAY note, "Hear the best match", "Have all N" and "Have some" (distance, Demo stock, each item with price and source, the nearest place for what is missing), Call, Directions, **Send prescription ahead** |
| `#/cover` (CH-13) | **Is it covered by PM-JAY?**: hospital, operation (her planned one with its label), card (photo, **Use the demo card**, say it, or tap and last 4) → four answers, eligibility, checklist, the desk's draft (Print, Copy), sources; "Indicative only; the scheme decides." "Ask by voice, step by step" runs the missing steps |
| `#/similar` (CH-15) | **People like me**: the notice first ("Before we compare": what is compared, no names, groups of 5 or more, no medicines; **Hear it and answer**; family reads or plays it to her). After her yes: summary, Play, her compared details with labels, up to 8 de-identified cases (% similar, progress), "Stop comparing my record". Demo and de-identified chips on every state |

## 11. Shared record `/record/` (CH-10, for the next doctor)

Claim: a signed-in Dictora doctor types her 6-digit code (or opens her QR's `?t=` link) → **Ask her to share**;
anyone else also gives a name and hospital (guest). "Waiting for approval" polls until she answers. After her
yes: header (name, age, sex, until when; "Some visits are hidden"), the brief (problems, medicines, allergies,
results, open loops, procedures, "Since her last visit") with a source button on each line (the quote, then the
note, transcript or item), "Rules mode" or "AI-found" chips, **Ask her record** (typed, Wispr Flow or the in-app
mic; quoted answers with sources), her timeline, the panels "Patients like this one" (CH-15) and "Is it covered
here" (CH-13), and **Start a consult** (a Dictora doctor: a visit at their hospital, **See her today**) or **Add
a note** (a guest). Any later 403 (she stopped sharing, 24 h over) replaces the page with its reason.

## 12. Doctor inbox `/inbox/` (CH-12)

Without a doctor session: a hint to use **Demo sign-in**. Signed in: new emergency alerts first ("Emergency
alert", red, her words, **Mark as seen**), then questions ("Waiting for your reply"), then the rest. Each question shows her words, the English (or "not
translated"), who asked (her, or family such as "son") and the quoted lines of her record with their labels.
The reply is in English: the mic (cloud dictation, else the browser), Wispr Flow into the box, or typing →
**Preview** shows "She will read" in her language and "Back to English (machine)" (zero keys: "No translation key
on this server: she will see your English, with a note in Tamil that it is in English.") →
**Send** (only with an up-to-date preview). The header's Inbox count drops as items are answered or seen.
