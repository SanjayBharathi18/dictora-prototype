---
title: Hackathon brief
purpose: What the hackathon asks for, the dates, what we submit and how judges will review it.
read-when: Planning scope, writing the README, preparing the submission or the demo.
owns: hackathon facts, submission checklist, judge-review strategy
---

# Hackathon brief

> Source: hackos.scaler.com/wispr (landing page and dashboard), read 30 Nov 2026.
> The dashboard says its dates and scores are a **preview** and some items are "TBD".
> **Re-check the live dashboard before acting on any date below.**
> Items marked **(TO CONFIRM)** were not on the public pages.

## The event

| Item | Fact |
|---|---|
| Name | **India Runs on Voice** — a Scaler × Wispr Flow hackathon (dashboard header: "Build for Bharat") |
| Theme | Build voice-first tools for India, built hands-free with **Wispr Flow** |
| Our track | **02 Healthcare** (example given by organisers: "symptom intake in regional languages") |
| Languages | Any Indian language |
| Team | Solo or up to 3. Team locks after the first submission |
| Mandatory tool | **Wispr Flow** — sign in with the registered email; it unlocks rounds and prize eligibility |
| Prize pool | ₹30 L across 15 teams (1st ₹7 L, 2nd ₹5 L, 3rd ₹3 L, 4th–15th ₹1.25 L). "Prize details remain unconfirmed" |
| Finale | Round 3, 13 Dec 2026, on campus, live build + demo to Wispr leadership, AI founders, investors |

## Rounds and dates

| Round | What | Dates (landing page) | Dashboard says |
|---|---|---|---|
| 1 · Warm-up | Idea → prototype prompt → impact (each passes a quality check) | 5 Nov – 26 Nov | closes end of day 29 Nov |
| 2 · The build | Shared problem statement, build and submit | Problem 27 Nov · submit 29 Nov · shortlist 2 Dec | live link must work **until 2 Dec** |
| 3 · Finale | Build and demo in person | 13 Dec | — |

**(TO CONFIRM)** The exact Round 2 deadline and time zone. Today is 30 Nov 2026,
so check the dashboard right away for the real cut-off.

## What we submit (Round 2 dashboard list)

| # | Item | Dashboard wording | Our plan |
|---|---|---|---|
| 1 | Codebase | "On the Docker template" | This public repo, with `Dockerfile` + `docker-compose.yml`. **(TO CONFIRM)** the exact template the organisers give; adapt [guides/docker-setup.md](../guides/docker-setup.md) to it |
| 2 | Live link | "Working until 2 Dec" | HTTPS deploy of the same Docker image on Railway (mic needs HTTPS), e.g. `https://dictora.up.railway.app`. See [guides/docker-setup.md](../guides/docker-setup.md) |
| 3 | Video walkthrough | "Public link" | 2–3 min video; script in [docs/demo.md](demo.md) |
| 4 | Idea deck | "On your theme" | 8–10 slides; outline in [docs/demo.md](demo.md) |

FAQ: "Use the editor, terminal and AI tools you like, such as ChatGPT, Claude or
Cursor." Judging criteria are "shared in that round's details" — **(TO CONFIRM)**
paste them into the table below when visible.

## How judges will review (our strategy)

Judging weights were not public. We design for what any voice-hackathon judge checks:

| Likely criterion | How Dictora answers it | Where |
|---|---|---|
| **Voice is essential, not decoration** | Every step is voice: consent, intake, conversation, exam, diagnosis, Rx, orders, commands, read-back, patient instructions. Removing voice removes the product | [voice-flows.md](voice-flows.md) |
| **Use of Wispr Flow** | Wispr Flow is the doctor's dictation engine in every field; custom dictionary of drug names; snippets for common orders | [integration.md](integration.md) |
| **India / Bharat fit** | 7 languages, code-mixing, 1-0-1 dosing notation, A/F B/F timing, generic names in capitals, ABHA-ready patient IDs, token queue | [concept.md](concept.md) |
| **Works end to end** | Live link + Docker; works with zero keys via scripted demo | [plan.md](plan.md) |
| **Impact & measurability** | Timer per consultation, "minutes saved today", % AI fields edited | [problem.md](problem.md) |
| **Safety & trust** | No AI suggestions, read-back, confirm gate, sound-alike drug flags, consent, audit log | [concept.md](concept.md) |
| **Polish / UX** | One big mic, one primary action per screen, clinical design system | [design.md](design.md) |

### The 3-minute judge path (must always work)

1. Open the live link. The home page shows a **"Start judge tour"** button and a
   one-line explanation.
2. The tour opens today's queue, picks a revisit patient, and runs the **scripted
   Hindi-English consultation** (no mic needed) with live-looking transcript,
   Q&A conversion, findings, diagnosis, prescription with one amber flag, a
   lab test, a nursing order, the read-back, and confirm.
3. It ends on the outputs: printable A5 prescription, lab requisition, nursing
   task, and the patient instructions played aloud in Hindi.
4. A **"Try it live with your mic"** button repeats the flow with the judge's voice.

Details and timings: [docs/demo.md](demo.md).

## Submission checklist

- [ ] Public GitHub repo, README with: one-line pitch, GIF/screenshot, live link,
      video link, quick start (`docker compose up --build`), "How we used Wispr Flow",
      "How we used AI", architecture diagram, safety section, team.
- [ ] Live link on HTTPS, seeded with demo data, tested in Chrome on a phone and laptop
      the night before, and kept alive until the date on the dashboard.
- [ ] Video (public link), 2–3 min, follows the script in [docs/demo.md](demo.md).
- [ ] Deck (PDF + link), outline in [docs/demo.md](demo.md).
- [ ] Wispr Flow installed and signed in with the **registered email** for every member.
