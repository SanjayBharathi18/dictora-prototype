---
change: CH-17
title: Clean and harden — Design
---

# CH-17 · Clean and harden — Design

## Approach
Two waves of builders in git worktrees, each owning a disjoint set of files, merged into `feat/platform` with the
full gate after every merge (as for CH-10 to CH-16).

| Wave | Builder | Owns | Requirements |
|---|---|---|---|
| 1 | Tour | `src/home/**`, the tour parts of `src/consult/main.ts`, `src/lib/coach.ts`, the demo routes in `server/app.ts`, `server/ai/stage-runner.ts`, `shared/demo/script.ts`, `server/db/seed.ts`, their tests, `docs/**`, AGENTS.md, README.md, `specs/**` (except this folder), `prompts/*.md` | R1, R2, R3, R5.4 |
| 1 | Tooling | `package.json` and the lockfile, `eslint.config.js`, `knip.json`, `.github/**`, `.editorconfig`, `.nvmrc`, LICENSE, CONTRIBUTING.md, SECURITY.md, `scripts/**`. Also fixes lint and knip findings in every file the tour builder doesn't own | R4.1, R4.2, R5.1–R5.3 |
| 2 | Consult | `src/consult/**`, a new `e2e/consult.spec.ts`: first the e2e spec, then the split | R4.4, R4.5 |
| 2 | Modules | The other splits, the helper merges, a shared server test kit (`server/test/kit.ts`), and the remaining findings | R4.3, R4.4 |

## Rules for every refactor
- Behaviour doesn't change: no new features, no UI changes, no API changes.
- One concern per module; factories with closures, no classes (AGENTS.md code rules); names say what a module
  does.
- Exports exist only if used. A test-only seam stays only if a test uses it.
- `shared/` does no I/O; `src/` → `shared/` ← `server/` (codebase-map layering).

## Lint profile
ESLint 10 flat config (9 reached end of life in 2026): `@eslint/js` recommended and `typescript-eslint` recommended, with node and browser
globals.
- Tests may use `any`.
- `no-unused-vars` is left to tsc (`noUnusedLocals`).
- Rules that would only churn the code stay off, each with a one-line reason in the config.

## CI
`.github/workflows/ci.yml`:
- **`gate` job:** Node 22 (`.nvmrc`), `npm ci`, then check, lint, knip, test, format:check, secrets:check and
  build.
- **`e2e` job:** `npx playwright install --with-deps chromium`, then `npm run test:e2e`.

## Docs touched
- `docs/system.md` (layout, scripts), `docs/demo.md` (no judge tour; the knee case)
- AGENTS.md (context map, definition of done)
- `specs/discovery/codebase-map.md`, `specs/README.md` (status board)
