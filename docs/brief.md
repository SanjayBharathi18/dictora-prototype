---
title: Hackathon brief
purpose: What the hackathon asks for, the dates, what we submit and how judges will review it.
read-when: Planning scope, writing the README, preparing the submission or the demo.
owns: hackathon facts, submission rules, scoring known so far, judge-review strategy
---

# Hackathon brief

> Sources:
>
> - hackos.scaler.com/wispr: the landing page, the dashboard client code, and the public API `GET /api/hackathons/wispr/rounds`
> - the finalist announcement
>
> Last read **9 Dec 2026**.
>
> **Round 3 rules are not published yet.** Re-check `https://hackos.scaler.com/api/hackathons/wispr/rounds`; Round 3 will appear as `position: 3`.
> Items marked **(TO CONFIRM)** are still unknown. Ask on Discord or at `wispr.support@scaler.com`.
> Finale planning lives in [specs/product/finale-prd.md](../specs/product/finale-prd.md).

## The event

| Item | Fact |
|---|---|
| Name | **India Runs on Voice**, a Scaler × Wispr Flow hackathon (dashboard header: "Build for Bharat") |
| Theme | Build voice-first tools for India, built hands-free with **Wispr Flow** |
| Our track | **Healthcare access** (organisers' example: "symptom intake in regional languages"; Madurai brief: an older patient describes symptoms in Tamil and the doctor gets an English summary) |
| Languages | Any Indian language |
| Team | Solo or up to 3. The team locks after the first submission |
| Wispr Flow | Sign in with the registered email. Round 1 prize eligibility required a verified Flow sign-up |
| Prize pool | ₹30 L across 15 teams: 1st ₹7 L, 2nd ₹5 L, 3rd ₹3 L, 4th–15th ₹1.25 L each. Also a sponsored Singapore trip and an interview at Wispr |
| Finalist perks | 12 months of Wispr Flow Pro, Emergent AI credits, 30+ mentors, merch |

## Rounds and dates

| Round | What | Dates |
|---|---|---|
| 1 · Warm-up | Idea → prototype prompt → impact. Score /75, scaled to 10 points | 5 Nov – 30 Nov |
| 2 · The build | Working prototype, one core flow end to end. **Submitted once** | 27 Nov – **1 Dec 23:59 IST** |
| Shortlist | Finalists announced | 2–4 Dec |
| 3 · Finale | "Round 3 picks up where Round 2 left off … turn it into a finished product." Build and demo in person in front of Wispr leadership, AI founders and investors. "Live reveal with Wispr leadership" | **Sun 13 Dec**, Scaler's new campus. Check-in from 7:30 AM (team slots by email); ends 8:00 PM. Food provided; travel and stay not |

## Round 2 rules (official; assume they carry into the finale)

Code. *"We start your app from this code. If it does not start, your build cannot move ahead."*

1. Keep your GitHub project public, so we can open it.
2. Add a Docker setup file (`docker-compose.yml`). It lets us start your app with one command.
3. Open your app on a port in `docker-compose.yml`. We open that port, and it must show your app.
4. Your app must start and show its main screen **without any secret keys**. We do not add keys for you. If a feature needs one, it can show a "key not set" message.
5. If your app uses environment variables, add a `.env.example`. **Your app must start without a `.env` file.**
6. Write your own code during the hackathon, about 300 lines or more.

The other three items:

- **Video:** YouTube, public or unlisted, **≤ 3 min**, showing the product working.
- **Deck:** PDF, ≤ 30 pages. *"We read the words in your deck, not the pictures."* It must cover:
  1. problem and solution
  2. who it is for and how many there could be
  3. what it depends on (voice tools, AI models, services) and what happens if they get costly or stop working
  4. launch plan
- **Live link:** optional; *"a small bonus if it works, never a reason to fail."* Keep it working until results are out.

Organisers' method:

1. Judge the idea (real, frequent; voice meaningfully better).
2. Design it voice-first.
3. Build one narrow use case that works.
4. **Test with a few real users, who finish the task unaided.**

## Scoring known so far

| Round | Weighting |
|---|---|
| R1 | Prompt rubric: theme fit 25%, completeness 25%, clarity and specificity 20%, buildability 15%, originality 15%. Impact rubric: theme fit 25%, impact 25%, specificity and reasoning 20%, adoption feasibility 15%, originality 15% |
| R2 | **Final R2 score = 90% build + 10% R1 score.** The build rubric itself was not published |
| R3 | **(TO CONFIRM)** The prize table says "highest total score": cumulative, or finale only? |

## Open questions for the organisers (ask now)

1. **(TO CONFIRM)** The finale rubric, and whether R1/R2 scores carry into the ranking.
2. ~~Can we keep building between now and 13 Dec?~~ **Yes**: building before the finale is allowed (team, 10 Dec; [platform-discovery.md](../specs/product/platform-discovery.md) A1).
3. **(TO CONFIRM)** What we submit at the finale (repo, video, deck again?); pitch, demo and Q&A length.
4. **(TO CONFIRM)** What the "live reveal with Wispr leadership" is: a new constraint on the day?
5. **(TO CONFIRM)** Venue Wi-Fi, power, projector/HDMI; can we bring our own mic and hotspot?

## How judges will review (our strategy)

| Likely criterion | How Dictora answers it | Where |
|---|---|---|
| **Voice is essential, not decoration** | Every step is voice: consent, intake (CH-02), conversation and interpretation (CH-03), dictation, Rx, commands, read-back, patient instructions | [voice-flows.md](voice-flows.md) |
| **Theme fit** | Healthcare access: symptom intake in the patient's language, an English summary for the doctor, instructions spoken in the patient's language | [specs/product/finale-strategy.md](../specs/product/finale-strategy.md) |
| **Use of Wispr Flow** | Flow is the doctor's dictation engine in every field (burst detection, Flow chip, dictionary pack); the team builds by voice | [integration.md](integration.md) |
| **Works end to end** | Live link (Live AI after CH-01) + Docker that starts with zero keys + the knee journey, also run as a test (`server/journey.test.ts`) | [specs/quality/knee-journey-runbook.md](../specs/quality/knee-journey-runbook.md) |
| **Real users** | Field sessions with elders, doctors and a pharmacist | [specs/product/field-validation.md](../specs/product/field-validation.md) |
| **Safety and trust** | Never suggests, grounding, read-back, LASA and allergy flags, confirm gate, consent, audio never stored | [concept.md](concept.md) |
| **Business** | One beachhead, a pricing model, cost per consult | [specs/product/unit-economics.md](../specs/product/unit-economics.md) |

The judge path: the knee journey ([demo.md](demo.md) §3 and the [runbook](../specs/quality/knee-journey-runbook.md)).

## Submission checklist (finale; adjust when the Round 3 rules are published)

- [ ] Public repo; README with the pitch, live link, video link, quick start (`docker compose up --build`), "How we used Wispr Flow", "How we used AI", safety section and team.
- [ ] Clean clone starts with **no `.env` and no keys** ([test-strategy.md](../specs/quality/test-strategy.md) §4).
- [ ] No secrets in the repo (CH-01).
- [ ] Live link on HTTPS with Live AI; tested on a phone and a laptop the night before.
- [ ] Video ≤ 3 min; deck PDF ≤ 30 pages covering the four required sections.
- [ ] Wispr Flow installed and signed in with the **registered email** for every member.
