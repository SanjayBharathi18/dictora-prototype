# Contributing to Dictora

Read [AGENTS.md](AGENTS.md) first. Its hard rules, stack and code rules apply to everyone who changes this
repo, people and coding agents alike.

## Setup

- Node.js 22.18 or later (`.nvmrc`), then `npm ci`.
- `npm run build` once, then `npm run dev` for the server on http://localhost:8080 (the API and the built
  pages). `npm run dev:web` runs Vite with hot reload and sends `/api` to that server.
- No keys are needed. Without a `.env` the app uses the scripted demo, the rule-based parsers and the browser
  microphone. For the live AI and speech services, copy `.env.example` to `.env`.
- `docker compose up --build` runs the app as it ships.

## Scripts

| Script                          | What it does                                                           |
| ------------------------------- | ---------------------------------------------------------------------- |
| `npm run check`                 | Type-checks the server, the pages and the tests (`tsc`)                |
| `npm run lint`                  | ESLint                                                                 |
| `npm run knip`                  | Finds unused files, exports and dependencies                           |
| `npm test`                      | Unit and API tests (`node --test`)                                     |
| `npm run test:e2e`              | Playwright specs (once per machine: `npx playwright install chromium`) |
| `npm run format`                | Prettier; `npm run format:check` only checks                           |
| `npm run secrets:check`         | Fails if a file looks like it holds a key                              |
| `npm run build`                 | Builds the pages into `dist/`                                          |
| `npm run seed`                  | Resets the demo data in `DATA_DIR`                                     |
| `npm run probe:safety -- <url>` | Checks the core safety rules against a running app                     |

CI runs check, lint, knip, test, format:check, secrets:check and build on every push and pull request, and
the Playwright specs in a second job (`.github/workflows/ci.yml`).

## Spec workflow

Every feature, bug fix or enhancement starts as a change folder in `specs/changes/` (requirements, design,
tasks) and obeys [specs/constitution.md](specs/constitution.md). A bug goes into the bug backlog before it is
fixed. [specs/README.md](specs/README.md) explains how changes flow, their IDs and the status board. When a
change ships, its facts go into the `docs/` file that owns them.

## Commits

Small commits in the Conventional Commits style, with the spec ID: `feat(CH-02.T5): …`, `fix(BUG-004): …`,
`docs(CH-01): …`. Give the reason for each new dependency in its commit message. Scripts in `package.json`
must also run in Windows PowerShell, so no bash-only syntax.

## Definition of done

The checklist is in [AGENTS.md](AGENTS.md) ("Definition of done"). The pull-request template repeats it,
together with the gate checklist from the constitution.

## Toolchain notes

- `tsc` is TypeScript 7, installed as `@typescript/native`. The package named `typescript` is Microsoft's
  TypeScript 6 compatibility alias (`@typescript/typescript6`), because typescript-eslint needs the
  TypeScript 6 API. The `overrides` entry keeps typescript-eslint's optional TypeScript 7 peer on the same
  version. Keep all three when you upgrade.
- ESLint uses the recommended rules without type information (`eslint.config.js`). knip's entry files are in
  `knip.json`.
