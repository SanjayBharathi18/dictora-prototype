---
change: CH-01
title: Demo-ready hosting and key hygiene — Tasks
---

# CH-01 · Demo-ready hosting and key hygiene — Tasks

Rules:
- One task = one commit (`feat(CH-01.T<n>): …` / `chore(CH-01.T<n>): …`). Read [design.md](design.md) first.
- **T0 is manual and happens today.** T1 merges before anything else in this change.

- [ ] **T0 — Rotate keys and set host variables (manual, owner)** · est. 0.5 h · R2 (owner) · **today**
  - Do: design § "Manual steps" 0–2, 5 and 6. Do step 4 (revoke) right after T1 is deployed.
  - Also run the server audit's runtime checks (Appendix B), using the team's own keys:
    - **B1:** TTS parameter (BUG-065)
    - **B2:** Gemini accepts our request shape (BUG-090)
    - **B3:** data survives a redeploy (BUG-093)
    - **B6:** `X-Real-IP` vs `X-Forwarded-For` on Railway (BUG-041)
    - **B7:** speech endpoints and fields

    Record the results in the Log below.
  - Done when:
    - Railway has `GEMINI_API_KEY` and a **new** `SPEECH_API_KEY`.
    - `/api/config` on the live link reports `llmMode:"live"`.
    - The check is recorded in the [demo runbook](../../quality/demo-runbook.md).
  - Satisfies: R1.1, R1.2, R1.3, R2.2 (rotation; revocation after T1)

- [x] **T1 — Remove the built-in key** · est. 1 h · R2 · ✓ `fix/stabilise`
  - Files:
    - delete: `server/builtin-keys.ts`
    - change: `server/config.ts`, `.env.example` (all vars documented, no values), `README.md` ("Add a key for Indian-language speech"), `AGENTS.md` hard rule 9 (drop the exception), `docs/system.md` §6 (env table), `docs/integration.md`, `guides/docker-setup.md`
  - Do:
    - Delete the file and remove the import.
    - `USE_BUILTIN_KEYS` → one `config_deprecated` warning, then ignored.
    - Check that no other file imports the built-in keys (`git grep builtin-keys`).
  - Done when:
    - A clean clone with no `.env` starts with "Browser mic" and "Rules mode" (C7).
    - `npm test` passes.
    - `git grep -n builtin` shows only the docs explaining the removal.
  - Satisfies: R2.1, R2.4, R2.5

- [ ] **T2 — Secret scan and push protection** · est. 1.5 h · R2 · after T1 · script done on `fix/stabilise` (`npm run secrets:check` passes); **owner:** enable GitHub secret scanning and push protection
  - Files: new `scripts/secrets-check.ts` + `scripts/secrets-check.test.ts`; `package.json` (`secrets:check`; add `scripts/**/*.test.ts` to `test`)
  - Do:
    - The patterns from the design.
    - Compute the revoked-key SHA-256 **locally**, from the value in your password manager or the old commit, and paste only the hash. Never paste the key into chat, the PR or the script.
    - The owner enables GitHub secret scanning and push protection.
  - Done when:
    - `npm run secrets:check` passes on `main` and fails on a test branch containing a fake `AIza…` string.
    - Push protection shows as enabled.
  - Satisfies: R2.3

- [ ] **T3 — Model health and the honest LLM badge** · est. 3 h · R2 (server) + R1 (badge)
  - Files:
    - server: new `server/ai/model-health.ts` + test; `server/ai/llm.ts`, `server/main.ts`, `server/app.ts` (`/api/config`)
    - shared: `shared/schemas/api.ts` (`AppConfig.llmReason`, `publicUrlIsLocal`)
    - client: `src/lib/shell.ts` (tooltip, runtime downgrade), `src/consult/main.ts` (signal the downgrade from the `/ai/structure` response)
  - Done when:
    - With a deliberately wrong `LLM_MODEL` and a right fallback, calls go straight to the fallback after the probe.
    - With all models wrong, the badge reads "Rules mode" and the tooltip reads "No AI model available".
    - `/healthz` answers within 50 ms during the probe.
  - Satisfies: R3.1, R3.2, R3.3, R1.1 (honest reporting)

- [x] **T4 — Correct client IP** ∥ · est. 1 h · R2 · ✓ `fix/stabilise`
  - Files: new `server/guard.ts` + `net.test.ts`; `server/config.ts` (`TRUST_PROXY`); `server/routes/visits.ts`, `server/routes/speech.ts`, `server/routes/patients.ts` (use `clientIp`)
  - Done when:
    - Unit tests pass.
    - `git grep "x-forwarded-for"` finds only `server/guard.ts`.
  - Satisfies: R4.1

- [ ] **T5 — Daily budgets** · est. 3 h · R2 · after T4
  - Files: new `server/budget.ts` + test; `server/db/connection.ts` (migration `usage_day`); `server/config.ts` (budget vars with hosted defaults); the metering points in `server/routes/speech.ts`, `server/routes/visits.ts`, `server/routes/patients.ts`; `server/app.test.ts`
  - Done when:
    - Exceeding each budget returns 429 `budget_exceeded` with `scope`.
    - Budgets survive a restart (temp DB test).
    - `0` means unlimited.
  - Satisfies: R4.2, R4.3 (server)

- [x] **T6 — Client fallbacks on budget and speech errors** · est. 2 h · R1 · after T5 · ✓ `fix/stabilise`
  - Files: `src/consult/main.ts` (`onCloudError` 495–504 → session switch to Web Speech), `src/voice/cloud.ts` (surface status codes), `src/lib/shell.ts` (badge change), `src/home/main.ts` (quick-add uses the same switch)
  - Done when:
    - Forcing 429 on `/api/speech/transcribe` (DevTools request blocking with a mocked response) switches to the browser mic with one toast.
    - The consult continues.
  - Satisfies: R4.3 (client); fixes FE-24

- [ ] **T7 — Demo status, warm-up and runtime budgets** · est. 3 h · R2 · after T3, T5
  - Files: new `server/metrics.ts`; `server/app.ts` (demo routes), `server/routes/speech.ts` + `server/ai/llm.ts` (latency samples), `server/config.ts` (`DEMO_ADMIN_CODE`, `GIT_SHA`), `Dockerfile` (`ARG GIT_SHA` → env), `server/app.test.ts`
  - Done when:
    - `GET /api/demo/status` shows models, budgets, latency p50/p90 and recent errors, with no secrets or PHI (test).
    - `warmup` and `PATCH budgets` return 403 without the code.
    - Phrase warm-up is a no-op until CH-07.
  - Satisfies: R5.1, R5.2, R5.3, R3.4, R4.4

- [x] **T10 — Protect the demo reset on the live link** ∥ · est. 0.5 h · R2 · **minimum set** (pulled forward from the T7 scope) · ✓ `fix/stabilise`
  - Files: `server/config.ts` (`DEMO_ADMIN_CODE`, `hosted` flag), `server/app.ts` (`/api/demo/reset` 88–92), `src/home/main.ts` (51–59: hide the button unless `?admin=1`), `server/app.test.ts`
  - Do: compare the `x-demo-admin` header with `crypto.timingSafeEqual`. T7 later reuses the same helper for `warmup` and budgets.
  - Done when:
    - Hosted without the header → 403.
    - Hosted with the code → 200.
    - Local → unchanged.
    - The button is hidden on the live link.
    - The [demo runbook](../../quality/demo-runbook.md) says how the team resets on the show morning.
  - Satisfies: R5.4 · fixes BUG-064 (reset half; the tour half is CH-06.T3)

- [x] **T8 — One source for share and QR URLs** ∥ · est. 1 h · R1 · ✓ `fix/stabilise`
  - Files: `src/consult/main.ts` (1348–1349), `src/print/main.ts` (36), `src/consult/render.ts` (Send-tab warning), `server/app.test.ts` (publicUrl from `RAILWAY_PUBLIC_DOMAIN`)
  - Done when:
    - Locally the Send tab warns "This QR only works on this computer".
    - On Railway the QR uses the https domain.
    - The test passes.
  - Satisfies: R6.1; fixes FE-40

- [ ] **T9 — Deploy and verify** · est. 0.5 h · R3 · last
  - Do:
    - Deploy `main`, then run the T-24 h checks in the [demo runbook](../../quality/demo-runbook.md): phone on mobile data, Live AI + Cloud speech badges, QR over HTTPS plays audio.
    - Revoke the old key (manual step 4).
  - Done when: the runbook entries are ticked and RISK-01 / RISK-02 are updated to "mitigated".
  - Satisfies: R1.3, R2.2 (revocation), R6.2

## Coverage check

| Requirement | Tasks |
|---|---|
| R1.1 | T0, T3 |
| R1.2 | T0, T1 |
| R1.3 | T0, T9 |
| R2.1 | T1 |
| R2.2 | T0, T9 |
| R2.3 | T2 |
| R2.4, R2.5 | T1 |
| R3.1–R3.3 | T3 |
| R3.4 | T7 |
| R4.1 | T4 |
| R4.2 | T5 |
| R4.3 | T5, T6 |
| R4.4 | T7 |
| R5.1–R5.3 | T7 |
| R5.4 | T10 |
| R6.1 | T8 |
| R6.2 | T9 |

## Log
- 2026-12-09: Tasks written.
- 2026-12-09: Added T10 (reset guard, BUG-064) as its own task so it can ship in the minimum set without the rest of T7.
