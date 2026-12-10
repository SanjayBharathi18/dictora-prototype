---
change: CH-01
title: Demo-ready hosting and key hygiene
status: Proposed
priority: Must
owner: R2 (server, AI, infra)
depends-on: []
constitution: [C7, C8, C9, C12, C14]
---

# CH-01 · Demo-ready hosting and key hygiene: Requirements

## Why

Verified on 9 Dec: the live link (`dictora-prototype-production.up.railway.app`) reports `llmMode: "rules"`. Judges who used it during Round 2 never saw Live AI. The Sarvam speech key is also **committed to the public repo** (`server/builtin-keys.ts`). Anyone can drain its quota or get it revoked, which would kill the in-app mic on stage.

The configured Gemini models (`gemini-3.5-flash-lite`, fallbacks `gemini-3.1-flash-lite`, `gemini-3.8-flash`) have never been checked at startup. A wrong name silently means Rules mode. This change makes the live link trustworthy for the finale ([finale-strategy.md](../../product/finale-strategy.md) §3, §8).

## Users and moment

| User | Situation | Need |
|---|---|---|
| Judge or investor | Opens the live link on their own laptop or phone during or after the pitch | Sees Live AI working, with no setup |
| Team (R2) | On stage, venue Wi-Fi, 8 jurors trying the QR at once | Keys that work, quotas that hold, a fast truthful health view |
| Anyone cloning the public repo | `docker compose up --build` | App starts with zero keys (C7); no secrets in git (C8) |

## Scope

- **In:** live-host configuration, key removal and rotation, startup model check, usage caps, trusted client IP for rate limits, a warm-up and status endpoint for demo day, README and docs updates.
- **Out:** auth and accounts (roadmap); moving off Railway; rewriting git history (see ADR-001).

## Requirements (EARS)

### CH-01.R1 Live AI on the live link
**User story:** As a judge, I want the live link to use the real AI pipeline, so that what I try matches what the team demos.
- **R1.1** WHERE the deployment has `GEMINI_API_KEY` set as a host variable, THE SYSTEM SHALL report `llmMode: "live"` in `GET /api/config` and show the "Live AI" badge.
- **R1.2** THE SYSTEM SHALL never read the Gemini key from any committed file.
- **R1.3** WHEN the live link is deployed, THE TEAM SHALL verify R1.1 from a phone on mobile data and record the check in the demo runbook.

### CH-01.R2 No secrets in the repository
**User story:** As the team, I want no keys in git, so that nobody can drain our quota and the repo is safe to show.
- **R2.1** THE SYSTEM SHALL contain no API key in any tracked file. `server/builtin-keys.ts` is deleted and `config.ts` reads `SPEECH_API_KEY` only from the environment.
- **R2.2** WHEN the change merges, THE TEAM SHALL have revoked the previously committed Sarvam key at the provider and issued a new key, stored only in Railway variables and local `.env` files.
- **R2.3** THE SYSTEM SHALL provide `npm run secrets:check`, which fails if a tracked file matches known key patterns. GitHub secret scanning with push protection SHALL be enabled on the repo.
- **R2.4** WHEN no speech key is set, THE SYSTEM SHALL start with the browser mic and the "Browser mic" badge (C7). The README SHALL say how to add a key for Indian-language cloud speech.
- **R2.5** IF `USE_BUILTIN_KEYS` is present in the environment, THEN THE SYSTEM SHALL ignore it and log one deprecation warning.

### CH-01.R3 Startup model self-test
**User story:** As the team, I want to know at boot which Gemini models actually answer, so that a typo or a retired model never silently drops us into Rules mode.
- **R3.1** WHEN the server starts with a Gemini key, THE SYSTEM SHALL probe each configured model in the background with a minimal JSON request (≤ 5 s each). The probe SHALL NOT block `/healthz`.
- **R3.2** THE SYSTEM SHALL use only models that passed, in the configured order, and re-probe failed models every 10 minutes.
- **R3.3** IF no model passes, THEN THE SYSTEM SHALL serve in Rules mode, report `llmMode: "rules"` with `llmReason` (e.g. `"no_model_available"`) in `/api/config`, and show the reason in the badge tooltip.
- **R3.4** THE SYSTEM SHALL expose model health (name, ok, latency ms, last checked; never keys) in the demo status endpoint (R5).

### CH-01.R4 Usage caps and correct client IP
**User story:** As the team, I want per-visitor and daily caps, so that one curious visitor or a script cannot exhaust our credits before the demo.
- **R4.1** THE SYSTEM SHALL derive the client IP from the first `X-Forwarded-For` hop WHERE `TRUST_PROXY=on` (default `on` when Railway variables are present), else from the socket.
- **R4.2** THE SYSTEM SHALL enforce configurable daily budgets: `SPEECH_DAILY_SECONDS_MAX` (global), `SPEECH_IP_DAILY_SECONDS_MAX`, `SPEECH_DAILY_CHARS_MAX` (translate + TTS characters, global; added 9 Dec in design), `LLM_DAILY_CALLS_MAX`, `LLM_IP_DAILY_CALLS_MAX`. The day is IST. A value of `0` means unlimited (the default for local runs).
- **R4.3** IF a budget is exceeded, THEN THE SYSTEM SHALL return `429 { code: "budget_exceeded", hint }`. The client SHALL fall back to the browser mic or Rules mode with an honest toast, and the consult SHALL continue.
- **R4.4** WHERE `DEMO_MODE=on`, THE SYSTEM SHALL let the team raise budgets at runtime with the demo admin code (R5.3), without a redeploy.

### CH-01.R5 Demo-day warm-up and status
**User story:** As R2 on stage, I want one place to see that everything is healthy and to pre-warm caches, so that the first demo request is fast.
- **R5.1** WHERE `DEMO_MODE=on`, `POST /api/demo/warmup` SHALL ping the healthy models and, if the phrase cache exists (CH-07.R2), pre-generate audio for the consent, intake and read-back phrases in the demo languages.
- **R5.2** WHERE `DEMO_MODE=on`, `GET /api/demo/status` SHALL return: uptime, `llmMode` and reason, model health, speech reachable (last call ok and latency), budgets used today, the last 10 error codes (no PHI), and the app version (git SHA).
- **R5.3** IF the request lacks the admin code (`DEMO_ADMIN_CODE` env, sent as the header `x-demo-admin`), THEN THE SYSTEM SHALL reject `warmup` and budget changes with 403. `status` may be public but SHALL contain no PHI or secrets.
- **R5.4 (BUG-064)** WHERE the deployment is hosted (`PUBLIC_URL` or `RAILWAY_PUBLIC_DOMAIN` set), `POST /api/demo/reset` SHALL require the admin code (403 without it), and the queue page SHALL hide "Reset demo data" unless opened with `?admin=1`. Locally, reset is unchanged. One judge must never be able to wipe another judge's session.

### CH-01.R6 Share links and QR on the live host
- **R6.1** THE SYSTEM SHALL build share and intake URLs from `PUBLIC_URL`, or else `https://$RAILWAY_PUBLIC_DOMAIN` (already implemented; keep it, and add a test).
- **R6.2** WHEN a QR from the Send tab or the intake card is scanned by a phone on mobile data, the page SHALL open over HTTPS and play audio. This is a runbook check.

## Voice path, fallback and states

| Step | Voice path | Fallback | States shown |
|---|---|---|---|
| Any in-app mic use | Cloud speech (new key) | Browser mic on 503, 429 or 5xx | "Cloud speech" / "Browser mic" badge; toast on fallback |
| Any structuring | Gemini (healthy models) | Rules | "Live AI" / "Rules mode" badge with reason tooltip |

## Latency budget

| Interaction | Target | How |
|---|---|---|
| First structuring call after deploy | ≤ 4 s | Warm-up pings models; no cold JSON-schema compile on the first user call |
| `/api/demo/status` | ≤ 300 ms | In-memory counters only; no outbound calls |

## Success measures

- Live link shows "Live AI" + "Cloud speech" on 3 different devices on 12 Dec.
- `npm run secrets:check` passes; GitHub reports no open secret alerts; the old key shows as revoked in the Sarvam console.

## Open questions

- Does the organizers' finale Docker check use the live link, a clean clone, or both? (Ask with the [docs/brief.md](../../../docs/brief.md) open questions.)
- Should the judges' copy get a separate rate-limited key? Recommended: yes, a second key for the public live link, and the team's key for the stage laptop.
