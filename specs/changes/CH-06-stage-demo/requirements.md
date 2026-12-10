---
change: CH-06
title: Stage demo — judge tour v2 ("Lakshmi's visit"), presenter mode, impact meter
status: Proposed
priority: Must
owner: R1 (UI), R3 (script + timing)
depends-on: [CH-02 (intake beat only; T1–T5 can start now)]
optional-deps: [CH-03, CH-07]
constitution: [C6, C7, C9, C12, C14]
---

# CH-06 · Stage demo — Requirements

## Why
The finale is decided in about 3 minutes on a projector in a noisy hall. The current judge tour
([docs/demo.md](../../../docs/demo.md) §3) tells the Round 2 story in Hindi (Ramesh) and does not show
intake or interpretation. Small text is unreadable from the jury table. We need: the new story, a mode
built for a projector, a fallback that needs no microphone and no internet, and a closing number that
sticks ([finale-strategy.md](../../product/finale-strategy.md) §2.2).

## Scope
- **In:** tour v2 in Tamil (Lakshmi) with the Hindi tour kept as an option; scripted intake and
  scripted interpreter turns; pre-recorded patient-language audio for tour lines; seed update; presenter
  mode; impact meter; presenter hotkeys; phone-frame view of the intake page.
- **Out:** video recording tooling; slide deck (non-code, private pitch notes).

## Requirements (EARS)

### CH-06.R1 Tour v2 storyline
- **R1.1** THE home page SHALL offer **"Start judge tour"** with a language choice: **Tamil (Lakshmi, new)** — default — and **Hindi (Ramesh, Round 2)**.
- **R1.2** THE Tamil tour SHALL run these beats with coach marks, in ≤ 3:00 (hard max 3:30):
  queue (token 15 Lakshmi waiting) → intake on a phone frame (scripted Tamil answers, read-back, submit)
  → queue shows "Intake ✓" → doctor opens consult: intake card in English, chief complaint, "Allergy
  mentioned: penicillin" → **Add to profile** → interpreter: 1 doctor turn + 1 patient turn (scripted;
  live if CH-03 is on and the presenter chooses "live") → Diagnosis dictation → Plan dictation →
  Prescription: "Amoxicillin 500…" → **red allergy flag** → "Dictora delete last" → read-back "yes" ×2
  → confirm → Send: Tamil instructions **spoken** + QR → pharmacy and nurse boards → end card.
- **R1.3** Coach-mark copy SHALL be ≤ 14 words each and SHALL name the user benefit, not the feature
  (e.g. "Lakshmi answers in Tamil while she waits. The doctor reads English.").

### CH-06.R2 Works with no mic and no internet
- **R2.1** WHILE the tour runs, THE SYSTEM SHALL not require microphone permission or any external
  service (scripted voice source, scripted LLM runner, scripted intake).
- **R2.2** THE patient-language audio for every tour line (consent, intake questions, read-backs, interpreter
  output, instructions) SHALL be bundled as static audio files generated once from the fictional tour
  text, so the tour plays Tamil voice even with Wi-Fi off and no Tamil voice installed. Files contain no
  personal data.
- **R2.3** IF a bundled audio file is missing, THEN THE SYSTEM SHALL show the text large and continue.

### CH-06.R3 Scripted interpreter turns
- **R3.1** THE tour SHALL include scripted interpreter turns (doctor English → Tamil audio; patient Tamil →
  English) rendered exactly like CH-03's live UI, labelled "Machine interpretation".
- **R3.2** WHERE CH-03 is enabled and the presenter presses **L** at the interpreter beat, THE tour SHALL pause
  and hand over to live interpreter mode; pressing **L** again resumes the script.

### CH-06.R4 Presenter mode
- **R4.1** WHEN the URL has `?present=1` or the presenter presses **P**, THE SYSTEM SHALL switch to presenter
  mode on all pages: base type ≥ 125 %, high-contrast tokens, the mic dock and the latest transcript
  lines enlarged, secondary panels collapsed, and a bottom **caption bar** showing the latest
  translated/recognised line in both languages.
- **R4.2** Presenter mode SHALL persist across pages for the session and be toggled off by **P**.
- **R4.3** Layout SHALL remain usable at 1280×720 (typical projector) with no horizontal scroll.

### CH-06.R5 Impact meter
- **R5.1** WHEN a consultation is confirmed, THE Send tab and the tour end card SHALL show: consult time
  (from start to confirm), words typed by the doctor (0 if all voice), patient language, and — WHERE
  CH-07's usage ledger exists — **AI cost this visit (₹)** with the price-table date in a tooltip.
- **R5.2** THE stats tile on the queue SHALL show today's minutes saved (existing), intakes completed, and
  average AI cost per consult (if CH-07).

### CH-06.R6 Presenter hotkeys and controls
- **R6.1** WHILE `DEMO_MODE=on`, THE SYSTEM SHALL support: **Space** pause/resume tour, **→** next beat,
  **←** previous beat, **Ctrl+Alt+R** reset demo (confirm dialog), **P** presenter mode, **L** live handover.
  None of these may collide with Wispr Flow hotkeys (`Ctrl+Win`, `Fn`, `Alt+Shift+Z`).
- **R6.2** A small, unobtrusive "Demo" menu (top-right, only in `DEMO_MODE`) SHALL expose the same actions
  for mouse users, plus "Show intake QR for token 15".

### CH-06.R7 Phone frame view
- **R7.1** THE SYSTEM SHALL offer `/intake/?c=<code>&frame=1` or a "Show on screen" action that renders the
  intake page inside a phone-sized frame next to the queue, for projectors when a real phone cannot be
  mirrored.

### CH-06.R8 Seed data for the story
- **R8.1** THE demo seed SHALL include token 15 **Lakshmi**, 62 F, Tamil, chronic hypothyroid (on file),
  **no allergy on file** (she reveals penicillin in intake), status waiting, no intake yet; and keep
  Ramesh (token 14, Hindi tour). `POST /api/demo/reset` SHALL restore exactly this state.
- **R8.2** Seed visits SHALL have consistent times (`arrivedAt ≤ startedAt ≤ confirmedAt`) — see BUG backlog.

### CH-06.R9 Tour robustness (added 9 Dec after the frontend audit)
The current tour engine has demo-breaking defects. They are fixed here, not in CH-04, because tour v2 reuses the same engine. IDs are listed in [bug-backlog.md](../../discovery/bug-backlog.md).
- **R9.1** WHEN the tour finishes, is exited or the page reloads, THE SYSTEM SHALL NOT restart the tour. No `tour=1` URL parameter; the tour state lives in `sessionStorage` and is cleared on exit.
- **R9.2** WHILE a tour is running, THE SYSTEM SHALL ignore a second start request (double click, a second tab, revisiting the queue page).
- **R9.3** THE tour SHALL wait for each action's result (request, TTS, dictation filing) before the next beat. Fixed delays are used only as minimum pacing.
- **R9.4** IF a beat fails (request error, confirm blocked, 15 s timeout), THEN THE tour SHALL stop at that beat. It SHALL show the reason and offer **Retry beat / Skip / Exit**, and SHALL NOT show "Tour complete".
- **R9.5** THE tour SHALL use the patient and visit IDs returned by `POST /api/demo/tour`. It SHALL never depend on the timing of a phone lookup.
- **R9.6** WHILE the tour runs, page content outside the coach SHALL be inert (no clicks or typing). Presenter hotkeys still work.
- **R9.7** THE tour button, Demo menu and presenter hotkeys SHALL appear only when `DEMO_MODE=on`.
- **R9.8** Scripted stage outputs SHALL be chosen by an explicit script key sent by the tour, not by an exact transcript match. Every scripted output SHALL pass the grounding guard unchanged.

## Latency budget
| Interaction | Target |
|---|---|
| Tour beat transitions | ≤ 300 ms after the previous beat ends |
| Tour total | 3:00 target, 3:30 max |
| Bundled audio start | ≤ 200 ms |

## Success measures
- 3 dress rehearsals on 12 Dec finish ≤ 3:30 with Wi-Fi **off** (scripted) and with Wi-Fi on (live beats).
- A person at the back of a classroom can read the caption bar.
