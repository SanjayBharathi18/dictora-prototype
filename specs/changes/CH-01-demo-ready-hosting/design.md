---
change: CH-01
title: Demo-ready hosting and key hygiene — Design
docs-touched: [docs/system.md §4 §6 (env vars), docs/integration.md, guides/docker-setup.md, README (keys), AGENTS.md hard rule 9, .env.example]
---

# CH-01 · Demo-ready hosting and key hygiene — Design

## Overview

Four independent pieces. The manual key steps happen **first, today**, and each code piece is shippable on its own:

1. **Keys:**
   - Remove the committed speech key, and revoke and rotate it at the provider ([ADR-001](../../adr/ADR-001-remove-committed-speech-key.md)).
   - Put the Gemini key on Railway, so the live link shows Live AI.
   - Add a secret scan.
2. **Model health:** a background self-test chooses the working Gemini models. `llmMode` becomes a runtime value with a reason, and the badge tells the truth (C6).
3. **Budgets:** a correct client IP, plus daily budgets for speech and LLM use, so a public link can't drain the team's credits. Budget errors degrade honestly to the browser mic or Rules mode.
4. **Demo operations:** `GET /api/demo/status` and `POST /api/demo/warmup`, plus runtime budget changes behind an admin code.

```mermaid
flowchart LR
  subgraph Boot
    A[loadConfig: env only] --> B[serve → /healthz 200]
    B --> C[modelHealth.start: probe each model ≤5 s, in background]
  end
  C -->|healthy list| D[createLlm iterates healthy models]
  C -->|mode + reason| E[/api/config llmMode, llmReason/]
  F[request] --> G[clientIp: TRUST_PROXY ? first XFF hop : socket]
  G --> H{budget.allow scope, ip, units}
  H -->|no| I[429 budget_exceeded → client falls back]
  H -->|yes| J[speech / LLM call] --> K[budget.add + latency sample]
```

## Components

| Component | File | New/changed | Responsibility |
|---|---|---|---|
| Config | `server/config.ts` | changed | Remove the `BUILTIN_KEYS` import and logic. `SPEECH_API_KEY` comes from the environment only. If `USE_BUILTIN_KEYS` is set, log `config_deprecated` once and ignore it. New vars: `TRUST_PROXY`, the budgets, `DEMO_ADMIN_CODE`, `GIT_SHA` |
| Built-in key file | `server/builtin-keys.ts` | **deleted** | — |
| Secret scan | `scripts/secrets-check.ts`, `package.json` `"secrets:check"` | new | Scans `git ls-files` text files for key patterns (below). Exit code 1 on a hit; prints file:line and the pattern **name only**, never the match |
| Model health | `server/ai/model-health.ts` | new | `createModelHealth(cfg, fetchFn)` → `start()`, `healthy(): string[]`, `markFailed(model, kind)`, `snapshot(): ModelHealth[]`, `mode(): {llmMode, llmReason}`. **The probe uses the real request shape**: the `LlmDiagnosis` response schema, the dictation "Acute pharyngitis." and the configured `thinkingLevel`. It passes only on a 200 + zod parse + a grounded item, which catches 400s for schema or thinking settings (audit §5.5, BUG-090). It never blocks `/healthz` or `/readyz`: a vendor outage must not cause Railway restart loops |
| Speech probe | `server/speech-health.ts` | new | When a speech key is set: TTS "नमस्ते" (hi-IN) → feed that audio to STT and expect non-empty text → translate "Take one tablet" en→hi. This catches the TTS parameter bug (BUG-065) and model or endpoint drift (BUG-095). The result is reported in `/api/demo/status`; if STT fails, `/api/config` reports `sttProvider:"browser"` |
| LLM client | `server/ai/llm.ts` (`createLlm` 34–120) | changed | Iterates `health.healthy()` (configured order until the probe finishes). A runtime 404 or a "model not found" error calls `markFailed` |
| Startup | `server/main.ts` | changed | Calls `health.start()` after `serve` (never blocks `/healthz`); logs model health once |
| Client IP | `server/guard.ts` | new | `clientIp(c, cfg)`. `TRUST_PROXY=railway`: use `X-Real-IP`, which Railway documents as the client IP. `TRUST_PROXY=on` (generic proxy): use the **right-most** `X-Forwarded-For` hop, the one added by our proxy; the left-most hops are client-controlled. Otherwise: the socket address (`getConnInfo(c)`). Values are validated as IPs (corrected 9 Dec after audit SV-03) |
| Rate limiters | `server/http.ts` (`createRateLimiter` 60–68), `server/routes/visits.ts` (`aiLimit` 122), `server/routes/speech.ts` (`guard` 26–35), `server/routes/patients.ts` | changed | Use `clientIp`; today they key on the raw header, which anyone can spoof. Apply a limiter to **every** `/api/ai/*` and `/api/speech/*` route: `/ai/instructions` and `/ai/quick-add` have none today (BUG-082). Sweep idle keys every minute so the map cannot grow without bound (BUG-083) |
| Speech error mapping | `server/routes/speech.ts` (`fail` 36–46), `server/speech.ts` (`call`) | changed | Provider 429 → 429 `speech_busy` (with `Retry-After`); 401/403 → 503 `speech_unavailable`; 5xx and timeouts → 502 `speech_failed`. Responses are zod-validated; one retry on 5xx (BUG-097) |
| LLM chain | `server/ai/llm.ts` (78–79) | changed | Treat a 400 as "try the next model" once, so one unsupported parameter cannot kill the whole chain (BUG-090). Per-stage budgets: first model 4 s, each fallback 3 s, total ≤ `LLM_TIMEOUT_MS`. Pass an `AbortSignal` from `/ai/instructions` (BUG-098) |
| Demo reset guard | `server/app.ts` (`/api/demo/reset` 88–92), `src/home/main.ts` (51–59) | changed | On hosted deployments, reset requires `x-demo-admin`, and the button is hidden unless `?admin=1` (BUG-064). Locally it is unchanged |
| Budgets | `server/budget.ts`, `server/db/connection.ts` (migration `usage_day`) | new | `allow(scope, ip, units)` / `add(scope, ip, units)`. Scopes `speech_sec`, `speech_chars`, `llm_calls`. IST day. In memory with write-through to SQLite, so a redeploy doesn't reset the budgets |
| Metering | `server/routes/speech.ts`, `server/routes/visits.ts` (`/ai/structure`, `/ai/instructions`), `server/routes/patients.ts` (`/ai/quick-add`) | changed | STT seconds = (WAV bytes − 44) / 32000 for 16 kHz mono 16-bit, counted ×2 when the conversation path makes two calls. Chars = the text length sent to translate or TTS. LLM calls = 1 per stage call |
| Latency stats | `server/metrics.ts` | new | A ring buffer (200 samples) per type (`stt`, `tts`, `translate`, `llm`, `interpret`) → p50 / p90; the last 10 error codes (no PHI) |
| Demo ops routes | `server/app.ts` (next to `/api/demo/reset`) | changed | `GET /api/demo/status`, `POST /api/demo/warmup`, `PATCH /api/demo/budgets`, all only with `DEMO_MODE=on`. Admin header `x-demo-admin` compared with `crypto.timingSafeEqual` |
| Config endpoint | `server/app.ts` (`/api/config`) | changed | `llmMode` and `llmReason` from `health.mode()`; `publicUrlIsLocal: boolean` |
| Badges | `src/lib/shell.ts` (`modeBadges` 37) | changed | Tooltip shows `llmReason`. When an AI response comes back `mode:"rules"` with the "AI unavailable" warning while the badge says Live, switch the badge to "Rules mode (AI unavailable)" for the session (docs drift D-17) |
| Speech fallback | `src/consult/main.ts` (`onCloudError` 495–504), `src/voice/cloud.ts` | changed | After a 429 `budget_exceeded` / 503, or 2 consecutive 5xx: switch to Web Speech for the session, change the badge to "Browser mic", toast once (fixes FE-24) |
| QR and share URL | `src/consult/main.ts` (1348–1349), `src/print/main.ts` (36) | changed | Always use `cfg.publicUrl` (one source). If `publicUrlIsLocal`, the Send tab warns "This QR only works on this computer" (fixes FE-40) |

## Secret scan patterns (`scripts/secrets-check.ts`)

| Name | Pattern / rule |
|---|---|
| google-api-key | `AIza[0-9A-Za-z_\-]{35}` |
| generic-assignment | `(api[_-]?key\|secret\|token\|subscription[_-]?key)\s*[:=]\s*["'][A-Za-z0-9_\-]{20,}["']` (case-insensitive) outside `*.md` examples, `.env.example` and test fixtures marked `// fake` |
| revoked-sarvam-key | The SHA-256 of every 24–80-character `[A-Za-z0-9_\-]` token in tracked files is compared with **the SHA-256 of the revoked key**, which is stored in the script. The key itself is never written anywhere |
| dotenv-tracked | Any tracked file named `.env` or `.env.*` other than `.env.example` |

Binary files and `package-lock.json` are skipped. The script runs in under 2 s on this repo.

## API contract

**`GET /api/config`** gains these fields (type `AppConfig` in `shared/schemas/api.ts` 172–180):

```ts
llmReason: z.enum(["ok", "no_key", "probing", "no_model_available", "forced_rules", "forced_scripted"]),
publicUrlIsLocal: z.boolean(),
```

**`GET /api/demo/status`** (`DEMO_MODE=on`; public, with no PHI or secrets):

```ts
{
  version: string,                 // GIT_SHA or RAILWAY_GIT_COMMIT_SHA (first 7 chars)
  uptimeSec: number,
  llm: { mode, reason, models: [{ name, ok, latencyMs, lastCheckedAt, lastError }] },
  speech: { configured: boolean, lastOkAt: string|null, lastMs: number|null, lastErrorCode: string|null },
  budgets: { day: "YYYY-MM-DD", speechSec: {used, max}, speechChars: {used, max}, llmCalls: {used, max} },
  latency: { stt: {p50, p90, n}, tts: {…}, translate: {…}, llm: {…}, interpret: {…} },
  recentErrors: [{ at, route, code }]   // last 10
}
```

**`POST /api/demo/warmup`** (admin):
- Re-probes all models now, then pre-generates phrase audio for the consent, intake and read-back phrases in the demo languages **if** the CH-07 phrase cache exists.
- Returns `{models, phrasesWarmed}`.
- 403 `admin_required` without a valid header.

**`PATCH /api/demo/budgets`** (admin):
- Body: `{speechSecMax?, speechIpSecMax?, speechCharsMax?, llmCallsMax?, llmIpCallsMax?}`. Runtime only (lost on restart), audited as `budget_change`.

**Errors:** `429 {error:{code:"budget_exceeded", message, hint:"The demo's daily limit was reached. Using the browser microphone / quick rules instead.", scope}}`.

## Data

Budgets table (append it to `MIGRATIONS` at merge time):

```sql
CREATE TABLE usage_day (day TEXT NOT NULL, scope TEXT NOT NULL, key TEXT NOT NULL, units REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (day, scope, key));
```

- `key` is `"*"` for global totals or a **salted hash of the IP** (per-boot random salt). Raw IPs are not stored.
- Rows older than 7 days are deleted at boot.

## Defaults

| Variable | Local default | Hosted default (when `RAILWAY_ENVIRONMENT` is set or `PUBLIC_URL` is https) |
|---|---|---|
| `TRUST_PROXY` | off | on |
| `SPEECH_DAILY_SECONDS_MAX` | 0 (unlimited) | 36000 (10 h) |
| `SPEECH_IP_DAILY_SECONDS_MAX` | 0 | 1800 |
| `SPEECH_DAILY_CHARS_MAX` | 0 | 400000 |
| `LLM_DAILY_CALLS_MAX` | 0 | 3000 |
| `LLM_IP_DAILY_CALLS_MAX` | 0 | 300 |

Hosted defaults cap the worst day at about ₹1,000 in speech cost ([unit-economics.md](../../product/unit-economics.md)).

Venue NAT: every judge may share one IP, so on finale day either raise the per-IP limits with `PATCH /api/demo/budgets` or rely on the global cap. The stage laptop runs its own instance with an unlimited `.env`.

## Manual steps (owner; do them in this order)

0. **Today, first:** with the team's own key in a local `.env` (never the committed one), check that TTS works: `POST /api/speech/speak {"text":"வணக்கம்","lang":"ta-IN"}`. If it fails with an upstream 4xx, the parameter name is the likely cause (BUG-065: `target_language_code` vs `language_code`); fix it before anything else.
1. **Today:** create a **new** Sarvam key (stage) and a second one (live link) if the dashboard allows several. Set `SPEECH_API_KEY` on Railway, and in each teammate's local `.env` for development.
2. **Today:** set `GEMINI_API_KEY` on Railway, plus `LLM_MODEL` / `LLM_FALLBACK_MODELS` with names that pass the self-test. Use a key on a billing-enabled project for the finale, so the free-tier rate limits can't bite.
3. Merge T1 (code no longer reads the built-in key), then deploy.
4. **Revoke the old key** at the provider. Check the dashboard for usage we did not make, and note it in [risk-register.md](../../discovery/risk-register.md) (RISK-01).
5. On GitHub: Settings → Code security → enable **Secret scanning** and **Push protection**.
6. In Railway, confirm a **volume is mounted at `/data`** (BUG-093). Without one, every redeploy wipes the demo database.
7. Do not rewrite git history (ADR-001). The old key is dead once revoked.

## Error handling and fallbacks

| Failure | Detection | User sees | Recovery |
|---|---|---|---|
| All models fail the probe | `health.mode()` gives `no_model_available` | "Rules mode" badge; the tooltip gives the reason | Re-probe every 10 min; `warmup` forces it |
| A model fails at runtime | 404 / not found | — | Demoted; the next model is used; re-probed later |
| Budget exceeded (speech) | 429 `budget_exceeded` | Toast "Daily demo limit reached: using the browser microphone"; badge "Browser mic" | Web Speech for the session |
| Budget exceeded (LLM) | 429 on `/ai/structure` | "(Rules mode)" in the filing toast | The rules draft is applied |
| Probe network error at boot | Fetch error | "Rules mode", reason `probing`, then `no_model_available` | Retried |
| Wrong admin code | 403 | Status page: "Admin code required" | — |

## Security and privacy

- No key in git (scan + push protection). Keys live only in Railway variables and local `.env` (git-ignored).
- `status` exposes model names, counts and error codes only. No keys, transcripts or patient data.
- Spoofing the client IP is no longer possible when `TRUST_PROXY` is off. When it is on, only the first hop set by Railway's proxy is trusted.
- Budget keys are salted IP hashes, so no raw IPs are stored.

## Test plan

| Level | Test | File |
|---|---|---|
| Unit | `clientIp`: TRUST_PROXY on/off; a spoofed multi-hop header; IPv6; a garbage value | `server/guard.test.ts` |
| Unit | Budgets: IST day rollover; global vs per-IP; 0 = unlimited; persisted across reopen (temp DB) | `server/budget.test.ts` |
| Unit | Model health with a fake fetch: order kept; a 404 model demoted; all fail → `no_model_available`; re-probe | `server/ai/model-health.test.ts` |
| Unit | Secret scan: a fixture with a fake `AIza…` → hit; `.env.example` ignored; the revoked-key hash matches a test token | `scripts/secrets-check.test.ts` |
| API | `USE_BUILTIN_KEYS=on` with no env key → still `sttProvider:"browser"`, plus a deprecation log | `server/app.test.ts` |
| API | **Update the existing assertion** at `server/app.test.ts` 171–174, which expects `sttProvider:"cloud"` on a fresh start (it depends on the built-in key) | `server/app.test.ts` |
| Unit | `clientIp` with `TRUST_PROXY=railway` uses `X-Real-IP`; a generic proxy uses the right-most hop; a client-supplied left-most hop is ignored | `server/guard.test.ts` |
| API | Provider 401 → 503, 429 → 429, 500 → 502 (fake speech client) | `server/app.test.ts` |
| API | 429 `budget_exceeded` on `/speech/transcribe` and `/ai/structure`; `PATCH /demo/budgets` 403 without the code, 200 with it | `server/app.test.ts` |
| API | `/api/demo/status` has no fields named key / secret / token, and no patient names | `server/app.test.ts` |
| Manual | The live link on a phone on mobile data shows "Live AI" + "Cloud speech"; the QR opens over HTTPS and plays audio | [demo-runbook.md](../../quality/demo-runbook.md) T-24 h |
| Clean clone | `docker compose up --build` with no `.env` → Rules mode + Browser mic (C7) | [test-strategy.md](../../quality/test-strategy.md) §4 |

## Alternatives considered

- **Keep the committed key for "fresh clone has speech".** Rejected: the key is public, so it can be drained and auto-revoked. The judges run with no keys anyway (R2 rule 4), so the built-in key buys nothing for judging.
- **Rewrite git history to remove the key.** Rejected: forks and caches keep it, so revocation is the real fix (ADR-001).
- **An external rate-limit service (Redis).** Overkill for one instance; SQLite write-through is enough.
