---
adr: ADR-001
title: Remove the committed speech key; rotate it; do not rewrite git history
status: Proposed
date: 2026-12-09
---

# ADR-001 · Remove the committed speech key; rotate; no history rewrite

## Context
For Round 2 the owner committed a shared Sarvam key in `server/builtin-keys.ts` so a fresh clone had
Indian-language speech (AGENTS.md hard rule 9 exception). The repo is public, so the key is effectively
public: anyone can drain its quota or trigger revocation — on finale day that silently downgrades the
in-app mic to the browser fallback. The hackathon gate only requires the app to *start* without keys
(C7), which the browser-mic path already satisfies.

## Decision
Delete `server/builtin-keys.ts` and the `USE_BUILTIN_KEYS` logic; read `SPEECH_API_KEY` from the
environment only; revoke the old key at Sarvam and issue two new keys (team stage laptop; public live
link with tight budgets — CH-01.R4). **Do not rewrite git history**: the Round 2 submission was judged at a
specific commit; rewriting would break that reference and every clone, and revocation already makes the
leaked value useless.

## Consequences
- Fresh clones get the browser mic until a key is added (README explains how). C7 still holds.
- AGENTS.md hard rule 9 loses its exception; docs/integration.md §5 and docs/system.md §6 change.
- GitHub may show a historical secret alert — resolve it as "revoked".

## Alternatives
| Option | Why not |
|---|---|
| Keep the key, add rate limits | Still public; quota can be drained from anywhere, not only via our app |
| Proxy-only key via a hosted relay for clones | More infra on a 4-day timeline; same abuse surface |
| Rewrite history (`git filter-repo`) | Breaks the judged commit and forks; revocation is the real fix |
