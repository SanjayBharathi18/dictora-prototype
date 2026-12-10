---
change: CH-<nn>
title: <short name>
status: Proposed   # Proposed | Approved | In progress | Merged | Cut
priority: Must | Should | Could
owner: <name>
depends-on: [CH-..]
constitution: [C1, C4, ...]   # principles this change touches
---

# CH-<nn> · <Title> — Requirements

## Why
One paragraph: the user problem, who has it, and how this change serves the finale story
(link the section of `specs/product/finale-strategy.md` it supports).

## Users and moment
| User | Situation | What they need |
|---|---|---|

## Scope
- In: …
- Out: … (and why)

## Requirements (EARS)
Write each acceptance criterion as one testable sentence:
- Ubiquitous: `THE SYSTEM SHALL …`
- Event: `WHEN <trigger> THE SYSTEM SHALL …`
- State: `WHILE <state> THE SYSTEM SHALL …`
- Unwanted: `IF <bad thing> THEN THE SYSTEM SHALL …`
- Optional: `WHERE <feature/config> THE SYSTEM SHALL …`

### CH-<nn>.R1 <Requirement name>
**User story:** As a <user>, I want <capability>, so that <benefit>.
- **R1.1** WHEN … THE SYSTEM SHALL …
- **R1.2** IF … THEN THE SYSTEM SHALL …

## Voice path, fallback and states (C10, C11)
| Step | Voice path | Fallback | States shown |
|---|---|---|---|

## Latency budget (C12)
| Interaction | Target | How |
|---|---|---|

## Success measures
How we will know it worked (demo check + pilot metric).

## Open questions
- …
