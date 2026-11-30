---
title: Design system
purpose: The look and feel of Dictora — principles, colour palette, typography, spacing, components, motion, iconography and copy style for a hospital setting.
read-when: Building any UI, CSS or printout.
owns: design principles, colour tokens, type scale, spacing, component specs, motion, icons, copy style
---

# Design system — "Ward Calm"

A clinical, calm, high-contrast look for a busy, bright OPD. Built to be read in
one glance from 60 cm away by a tired doctor, on a cheap laptop or tablet, under
tube lights. **This is a new design — do not reuse the colours, fonts, sounds or
components of the team's earlier project.**

## 1. Principles

1. **Calm, not cold.** Soft cool background, white cards, one teal brand colour.
   No gradients, no glassmorphism, no decorative illustrations on clinical screens.
2. **Colour = meaning, never decoration.** Each semantic colour has exactly one job
   (table in §2). Colour is never the only signal — always add an icon and a word.
3. **The mic is the hero.** The biggest, most obvious element on every capture screen.
4. **Provenance is visible.** You can always tell what the AI drafted (violet),
   what needs attention (amber/red) and what the doctor verified (green).
5. **Numbers are sacred.** Doses, strengths, vitals: tabular figures, larger size,
   never truncated, never wrapped mid-value.
6. **Patient-facing = huge and native.** Patient screens use 24–32 px text in the
   patient's script, with Play buttons.
7. **Accessible by default.** WCAG 2.2 AA (most text AAA), 48 px touch targets,
   keyboard reachable, visible focus, `prefers-reduced-motion` respected.

## 2. Colour palette

All colours are CSS custom properties in `src/styles/tokens.css`. Components use
**only** tokens. Contrast ratios are against the surface they sit on.

### 2.1 Neutrals

| Token | Hex | Use |
|---|---|---|
| `--c-bg` | `#F4F7F9` | App background ("ward white", cool and soft on the eyes) |
| `--c-surface` | `#FFFFFF` | Cards, tables, dialogs |
| `--c-surface-2` | `#EAF0F3` | Table header, inactive tabs, input wells |
| `--c-line` | `#CBD5DC` | Borders, dividers |
| `--c-ink` | `#0F1E2A` | Primary text (≈ 16:1 on white) |
| `--c-ink-2` | `#3F5262` | Secondary text, labels (≈ 7.6:1) |
| `--c-ink-3` | `#647887` | Hints, timestamps, interim transcript (≈ 4.6:1) — not for essential info |

### 2.2 Brand and semantic

| Token | Hex | One job | Pair (bg tint) |
|---|---|---|---|
| `--c-primary` | `#0A6E6E` (clinical teal) | Primary actions, idle mic, active stage, links | `--c-primary-tint` `#E3F2F1` |
| `--c-primary-strong` | `#075353` | Hover/pressed primary, headings accent | — |
| `--c-record` | `#C0264F` (rose) | **Only** "microphone is live" (mic, pulse ring, tab dot) | `--c-record-tint` `#FBE7EC` |
| `--c-ai` | `#5B4BC4` (violet) | **Only** "AI draft — not yet verified" marker | `--c-ai-tint` `#EEEBFB` |
| `--c-verified` | `#1B7A3E` (green) | Doctor-verified, read-back confirmed, Done status | `--c-verified-tint` `#E3F4E8` |
| `--c-warn` | `#9A5B00` text on `--c-warn-tint` `#FFF1D6`, border `#E8A23A` | Missing field, check drug name, sound-alike (amber) | — |
| `--c-danger` | `#B42318` | Allergy match, blocking errors, delete (red) | `--c-danger-tint` `#FDE8E6` |
| `--c-info` | `#1F5FAE` | Neutral info: "Filed under Investigations" chips, Wispr Flow chip | `--c-info-tint` `#E6EFFA` |

Why these: teal reads as "clinical, trustworthy" and is distinct from both the
blue of hospital signage and the red of emergency. Recording uses rose (not
emergency red) so a live mic never looks like an error. Violet is rare in
clinical UI, so "AI drafted this" is unmistakable.

### 2.3 Status colours on the queue

| Status | Chip |
|---|---|
| Waiting | `--c-surface-2` bg, `--c-ink-2` text, clock icon |
| In consultation | `--c-primary-tint` bg, `--c-primary` text, stethoscope icon |
| Done | `--c-verified-tint` bg, `--c-verified` text, check icon |
| No show | `--c-surface-2` bg, `--c-ink-3` text, strike icon |

### 2.4 Print palette

Prescriptions and slips print **black on white** only, with one teal rule line under
the header (prints as dark grey on mono printers). No AI/amber colours on paper —
the printed note is confirmed by definition.

No dark mode in the prototype (OPDs are brightly lit). Instead, a **"Large text"**
toggle scales the root font size by 1.2.

## 3. Typography

| Role | Font | Why |
|---|---|---|
| UI text (Latin) | **Inter** (variable), weights 400/500/600/700 | Very legible at small sizes; tabular figures (`font-feature-settings: "tnum"`) |
| Indian scripts | **Noto Sans Devanagari, Noto Sans Kannada, Noto Sans Tamil, Noto Sans Telugu, Noto Sans Bengali** | Complete script coverage, matching x-height with Inter |
| Numbers in Rx/vitals | Inter with `font-variant-numeric: tabular-nums slashed-zero` | No ambiguous 0/O |
| Print | Inter (same); generic names in CAPITALS | Pharmacist legibility; NMC guidance favours legible generic names in capitals |

Inter is self-hosted through the `@fontsource-variable/inter` package (bundled by Vite), so
the app works on hospital networks that block Google Fonts. Indian scripts use the system's
fonts (Nirmala UI on Windows, Noto on Android/ChromeOS). Font stack:
`"Inter", "Noto Sans Devanagari", "Noto Sans Kannada", "Noto Sans Tamil", "Noto Sans Telugu", "Noto Sans Bengali", system-ui, sans-serif`.

Type scale (rem, root 16 px; 1.25 ratio):

| Token | Size | Use |
|---|---|---|
| `--t-xs` | 0.8125 (13 px) | Timestamps, legal footer — never essential info |
| `--t-sm` | 0.875 (14 px) | Labels, chips |
| `--t-md` | 1 (16 px) | Body, table cells |
| `--t-lg` | 1.25 (20 px) | Section titles, Rx drug names |
| `--t-xl` | 1.5625 (25 px) | Page titles, patient name |
| `--t-2xl` | 1.953 (31 px) | Patient-facing instruction text, token number |
| `--t-3xl` | 2.441 (39 px) | Big stats, kiosk questions |

Line height 1.5 body, 1.25 headings. Max line length 72ch for prose.

## 4. Space, shape, elevation

- Spacing unit `--s-1` = 4 px; scale 4, 8, 12, 16, 24, 32, 48, 64 (`--s-1`…`--s-8`).
- Radius: `--r-sm` 6 px (chips, inputs), `--r-md` 10 px (cards), `--r-full` (mic, pills).
- Elevation: cards use a 1 px `--c-line` border, no shadow. Dialogs and the mic dock
  use one shadow `0 8px 24px rgb(15 30 42 / 0.12)`.
- Touch targets ≥ 48×48 px; primary buttons 56 px tall.
- Layout grid: 12 columns, 24 px gutters, max width 1440 px. Tablet landscape
  (1024 px) is the minimum designed width; at < 900 px the left rail collapses into a
  top patient bar.

## 5. Components

| Component | Spec |
|---|---|
| **Mic button (hero)** | 112 px circle (88 px on tablet). Idle: `--c-primary` fill, white mic icon, label below ("Tap or press F2 to listen"). Listening: `--c-record` fill, white stop-square icon, two concentric pulse rings (1.6 s, ease-out), live level bar under it, elapsed timer `00:42`. Processing: teal ring spinner around a grey mic. Blocked: `--c-surface-2` fill, mic-off icon, help link. `aria-pressed` reflects listening; label changes are announced via `aria-live="polite"` |
| **Mic dock** | Sticky bottom-right card holding the mic, the language pills and the current mode label ("Conversation · Hindi") |
| **Dictation box** | Large `<textarea>` (min 3 lines, 18 px text), teal 2 px focus ring, placeholder "Hold Ctrl+Win and speak (Wispr Flow) — or press F2". A small "Wispr Flow ready" chip in `--c-info` when focused. Clears after each processed dictation |
| **Live transcript** | Final text in `--c-ink`; interim text in `--c-ink-3` italic; speaker tag pill (Dr / Pt); timestamp `--t-xs` |
| **Stage tabs** | Horizontal stepper: Q&A · Diagnosis · Plan · Prescription · Send. Active: teal underline 3 px + bold. Done: small green check. Keyboard: arrow keys |
| **AI draft marker** | 3 px left border `--c-ai` + tiny "AI draft" label (`--t-xs`, violet) on the item; disappears when the doctor edits or confirms |
| **Flag chip** | Amber: warn tint bg, amber border, triangle icon, text ("Duration not mentioned"). Red: danger tint, octagon icon. Clickable → focuses the field |
| **Rx table** | Columns: # · Medicine (generic CAPS + brand small) · Strength · Dose · Frequency (pattern `1-0-1` big + "BD" small) · Timing · Duration · Read-back (✓/pending) · ⋯. Row with a flag: amber row tint + left border; red for allergy. Cells are click-to-edit (turn into inputs for Wispr Flow) |
| **Filed-to chip** | `--c-info` chip "→ Investigations" on a newly filed item; click to move |
| **Undo toast** | Bottom-centre, 8 s, "Deleted Cetirizine · Undo" |
| **Patient card (rail)** | Name `--t-xl`, token badge, age/sex, language, MRN, allergies (red chips), chronic conditions, "Last visit" mini-summary |
| **Banner** | Top strip on clinical pages: shield icon + "Doctor-verified record. AI-assisted transcription." in `--c-ink-2` on `--c-surface-2`; plus mode badges: "Demo data", "Live AI" / "Rules mode", "Cloud speech" / "Browser mic" |
| **Badges** | Pill, `--t-xs` uppercase: Demo data (grey), Rules mode (amber outline), Live AI (teal outline), Wispr Flow (info) |
| **Stat tile** | Big number `--t-3xl` tabular + label: "Waiting 12", "Avg consult 2:41", "Minutes saved today 38", "AI fields edited 6%" |
| **Read-back panel** | Highlights the current row with a teal outline, shows the spoken sentence in big text with a speaker icon, and two 64 px buttons ✓ Correct / ✗ Change |
| **Confirm button** | Full-width 64 px `--c-verified` button "Confirm & finish (Ctrl+Enter)". Disabled state lists the blocking items |

## 6. Motion

| Token | Value | Use |
|---|---|---|
| `--m-fast` | 120 ms | Hover, focus |
| `--m-base` | 200 ms | Panels, chips appear |
| `--m-slow` | 320 ms | Stage change slide |
| Pulse | 1.6 s loop | Mic listening ring only |

New AI items fade + slide 4 px in (200 ms) so the eye catches where they landed.
Under `prefers-reduced-motion: reduce` all motion becomes instant and the pulse
becomes a static double ring.

## 7. Icons and sound

- Icons: **Lucide** (ISC licence) inline SVG, 20/24 px, 2 px stroke. Key icons:
  mic, mic-off, square (stop), stethoscope, clipboard-list, pill, flask-conical
  (tests), syringe (nursing), printer, volume-2 (play), shield-check (banner),
  alert-triangle (amber), octagon-alert (red), check-circle (verified), sparkles is
  **not** used (avoid "magic AI" vibes in a clinical tool).
- Sound: only two short earcons via Web Audio (no files): **start-listening** (soft
  rising two-note, 120 ms) and **stop-listening** (falling two-note). Never while TTS
  speaks. A single toggle in the header turns earcons off.

## 8. Copy style

- Plain, short, active voice. Say what happens and what to do next.
- Clinical words for the doctor; everyday words for patients.
- Buttons are verbs: "Start listening", "Confirm & finish", "Play for patient", "Print prescription".
- Errors: what happened + what to do. "Microphone blocked. Click the lock icon in the address bar and allow the microphone, or dictate with Wispr Flow."
- Never "AI suggests…". Use "Heard:", "Filed under:", "Needs your check:".
- Dates: `30 Nov 2026`; times: `10:42 am` IST; durations `2 min 41 s`.

## 9. Page layouts (desktop/tablet landscape)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Dictora ◦ OPD 3 · Dr Rao  [Live AI] [Cloud speech] [Patients speak: Hindi ▾] │  header 56 px
│ 🛡 Doctor-verified record. AI-assisted transcription.                          │  banner 32 px
├───────────────┬──────────────────────────────────────────────────────────────┤
│ PATIENT RAIL  │  Q&A ✓ · Diagnosis ✓ · PLAN · Prescription · Send             │  stage tabs
│ 280 px        ├──────────────────────────────────────────────────────────────┤
│ Token 14      │                                                              │
│ Ramesh Kumar  │   Stage content (dictation box, structured result)           │
│ 45 M · Hindi  │                                                              │
│ ⚠ Penicillin  │                                                ┌──────────┐ │
│ Last visit    │                                                │  (( 🎙 )) │ │  mic dock
│ 12 Oct: URTI  │                                                │ Pt: Hindi│ │
│               │                                                └──────────┘ │
└───────────────┴──────────────────────────────────────────────────────────────┘
```
