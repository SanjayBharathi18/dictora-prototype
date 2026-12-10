---
title: Wispr Flow setup guide
purpose: Step-by-step for the team to install and configure the Wispr Flow desktop app and use it with Dictora.
read-when: Setting up a team machine or preparing the demo machine.
owns: Wispr Flow human setup steps (product facts live in docs/integration.md)
---

# Wispr Flow setup guide

Wispr Flow is **mandatory** for the hackathon and is the doctor's dictation engine in
Dictora. Product facts: [docs/integration.md](../docs/integration.md) §1. Dictora uses
the **desktop app only** — there is no Wispr Flow API integration and no Wispr key.

## Part A — Desktop app (every team member, and the demo machine)

### A1. Install and sign in

1. Download Wispr Flow from **wisprflow.ai** (Windows 10/11 x64 or macOS 12+).
   It does not run on Linux, Chromebooks, VMs or remote desktops.
2. Sign in with the **same email you registered for the hackathon** — the hackathon
   unlocks rounds by that email (it can take up to 24 h after sign-in).
3. Apply the hackathon Pro code shown on your dashboard (Round 1 builders got
   1 month of Flow Pro).
4. Grant permissions:
   - Windows: allow microphone access (Settings → Privacy & security → Microphone).
   - macOS: Microphone **and** Accessibility (System Settings → Privacy & Security).
5. Do a test: open Notepad, hold **`Ctrl + Win`** (Windows) / **`Fn`** (Mac), say
   "Testing Dictora one two three", release. The text should appear.

### A2. Configure for Dictora

| Setting | Value | Why |
|---|---|---|
| Languages | English **+ Hinglish** (add Hindi if you dictate in Devanagari; add Tamil/Bengali explicitly if needed — they are not auto-detected) | Doctors mix Hindi and English; Hinglish writes Hindi in Latin letters and English normally |
| Dictionary | Paste the Dictora pack: open `http://localhost:8080/flow-dictionary.txt` (or the live link), copy all, add to Flow → Dictionary | Correct spelling of drug and test names (Pantoprazole, Montelukast, HbA1c…) |
| Snippets (optional) | e.g. "vitals normal" → `BP 120/80, pulse 78, temp 98.6, SpO2 99` (only if the doctor actually wants a template); "review five" → `Review after 5 days` | Speed for common phrases — still the doctor's own words |
| Hands-free mode | Learn the shortcut shown in Flow settings | Longer dictation without holding keys (conversation fallback) |
| Auto-cleanup / style | Keep light; check that clean-up does not change numbers or drug names | Medical text must stay verbatim |

Tip: test Kannada, Telugu and Marathi on your machine before promising them in
Flow — Wispr's help centre does not list them as auto-detected.

### A3. Using Flow inside Dictora

1. Open Dictora in **Chrome or Edge**. Start a consultation.
2. The current tab's **Dictation box** is already focused (teal ring, "Wispr Flow
   ready" chip). Hold `Ctrl + Win` and speak, e.g. in Diagnosis:
   *"BP 140 by 90, pulse 88, temp 100.2, throat congested, chest clear. Acute
   pharyngitis."*. Release.
3. Flow pastes the text; Dictora detects the burst (~0.7 s) and files it. The box clears.
4. Commands work too: dictate *"Dictora next"* or *"Dictora confirm"*.
5. To correct a cell: click it (it becomes a text field) and dictate the new value.
6. If text went nowhere: press `Alt + Shift + Z` (Windows) / `Ctrl + Cmd + V` (Mac) to
   paste the last transcript.

Do not remap Dictora's `F2` (in-app mic) onto Flow's keys. Flow and the in-app mic
can both be used in one consultation (Flow for the doctor's dictation, in-app mic —
cloud speech — for the patient conversation in the patient's language).

### A4. Record your hands-free build

The hackathon theme is "built hands-free with Wispr Flow". Use Flow to dictate:
prompts to Claude Code/Cursor, commit messages, README text, and the deck notes.
Capture 2–3 short screen clips of this for the video.

## Part B — No Wispr Flow API

The Wispr Flow API is gated ("exclusive access") and the team has no access, so
Dictora has no Wispr API mode, key or token route. The in-app mic uses the
Indian-language cloud speech service instead (key set in `.env` or the host's variables; see
[docs/integration.md](../docs/integration.md) §2). Wispr Flow desktop dictation works in
every text box regardless.

## Troubleshooting

| Problem | Fix |
|---|---|
| "Select a textbox first" | Click into the Dictation box (Dictora should auto-focus it — report a bug if not) |
| Text appears in the wrong box | Focus moved during dictation; use `Alt+Shift+Z` to paste again in the right box |
| Hindi comes out in Devanagari but you wanted Latin | Select **Hinglish** in Flow languages |
| Drug names misspelled | Add them to the Flow Dictionary (use the Dictora pack) |
| Corporate network blocks wisprflow.ai | Use a personal hotspot for the demo machine; Flow needs internet |
| Nothing happens on hotkey | Check Flow is running (tray icon), mic permission, and that no other app grabbed `Ctrl+Win` |
