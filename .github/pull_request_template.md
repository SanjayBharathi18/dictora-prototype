<!-- What this pull request does, and the change, bug or enhancement it belongs to (CH-nn, BUG-nnn, ENH-nnn). -->

## Definition of done

The definition of done from `AGENTS.md`, with the gate checklist from `specs/constitution.md`.

- [ ] Satisfies requirement IDs: …
- [ ] Clinical and patient safety (C1–C6, C15–C21) unchanged or strengthened; any change explained.
- [ ] Works in Chrome/Edge on a 1280×800 laptop and a 1024×768 tablet (landscape).
- [ ] Works through `docker compose up --build` on a clean machine.
- [ ] Works with no API keys (demo and rules path, C7) and with keys (live path).
- [ ] Voice path, fallback and every visible state (C10, C11); latency within budget or a loading state (C12).
- [ ] `npm run check`, `npm run lint`, `npm run knip`, `npm test`, `npm run format:check` and
      `npm run secrets:check` pass; no secrets added (C8).
- [ ] `npm run test:e2e` passes, and the knee journey in `specs/quality/knee-journey-runbook.md` still runs end
      to end.
- [ ] The `docs/` file that owns a changed fact is updated.
