---
title: Setup checklist
purpose: One-page list of accounts, tools and keys each team member needs, and the open questions to settle.
read-when: Day 1 of the build, and before the demo.
owns: prerequisites list, open questions
---

# Setup checklist

## Tools (each member)

- [ ] **Wispr Flow** desktop, signed in with the hackathon email ([wispr-flow-setup.md](wispr-flow-setup.md))
- [ ] **Node.js 22.18+** (`node --version`) — runs the `.ts` server directly
- [ ] **Docker Desktop** ([docker-setup.md](docker-setup.md))
- [ ] **Git** + a GitHub account; the repo is **public**
- [ ] **Railway** account (trial or Hobby plan) for the live link ([docker-setup.md](docker-setup.md) §5)
- [ ] **Chrome or Edge** (mic access; Web Speech fallback)
- [ ] Coding agent: Claude Code or Cursor, opened at the repo root so it reads `AGENTS.md`

## Keys

The Gemini key is not in the repo: put it in `.env` (copy `.env.example`; never commit
`.env`) or in the host's variables. A shared prototype key for the speech service is
built in (`server/builtin-keys.ts`, committed on purpose by the project owner); an env
key overrides it.

| Key | Needed for | Required? |
|---|---|---|
| `GEMINI_API_KEY` (Google Gemini) | Live AI structuring + patient-language instructions | Set it in `.env` or the host's variables (free key: aistudio.google.com/apikey). Without it: Rules mode + scripted demo |
| `SPEECH_API_KEY` (Indian-language cloud speech service) | In-app mic ("Cloud speech"), translation, patient-language voice | Provided via the built-in key or env. Without any key: Browser mic (Web Speech) |

`USE_BUILTIN_KEYS=off` ignores the built-in speech key (zero-key test). The owner rotates
it after judging.

## First run (no `.env` needed)

```powershell
docker compose up --build
```

Open `http://localhost:8080` → Start judge tour.

Without Docker (development):

```powershell
npm install
```

```powershell
npm run dev
```

## Open questions (settle and write the answer into the owning doc)

| Question | Owner doc |
|---|---|
| Exact Round 2 deadline and time zone (dashboard showed 29 Nov / end of day; today is 30 Nov) | [docs/brief.md](../docs/brief.md) |
| The organisers' "Docker template" — required layout? | [docs/brief.md](../docs/brief.md), [docker-setup.md](docker-setup.md) |
| Round 2 judging criteria and weights | [docs/brief.md](../docs/brief.md) |
| Railway subdomain `dictora` free? (else note the generated one in the README) | [docker-setup.md](docker-setup.md) |
| Native-speaker review of consent + instruction strings (kn, ta, te, bn, mr) | [docs/ai-pipeline.md](../docs/ai-pipeline.md) §8 |
