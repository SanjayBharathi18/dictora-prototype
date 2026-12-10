---
change: CH-<nn>
title: <short name> — Design
docs-touched: [docs/system.md §4, docs/voice-flows.md §…]   # update these when merged
---

# CH-<nn> · <Title> — Design

## Overview
Two or three sentences + a diagram.

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Server
  B->>S: …
```

## Components
| Component | File (new/changed) | Responsibility |
|---|---|---|

## API contract
For each route: method, path, zod request schema, response schema, errors (code + hint), rate limit.

## Data
Schema/migration changes (SQLite), JSON shapes (zod), what is stored, what is never stored.

## UI and states
Screens, each state (idle/listening/processing/heard/unclear/blocked/offline), copy text, keyboard path.

## Error handling and fallbacks
| Failure | Detection | User sees | Recovery |
|---|---|---|---|

## Security and privacy
PHI exposure, auth/capability codes, rate limits, logging (no transcript text in logs).

## Test plan
| Level | Test | File |
|---|---|---|
| Unit | … | `shared/…/*.test.ts` |
| API | … | `server/app.test.ts` |
| E2E | … | `e2e/*.spec.ts` |
| Manual/voice | … | demo runbook |

## Alternatives considered
Short; link an ADR if the decision matters later.
