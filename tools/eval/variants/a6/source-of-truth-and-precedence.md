# Source-Of-Truth And Precedence

Which document wins when facts conflict, and how to resolve staleness.

## Precedence Order (highest wins)

1. `docs/context/project-context.md` — identity, freshness, real verification
   commands.
2. Owner docs for the touched surface (`docs/requirements/`, `docs/design/`,
   `docs/architecture/`) — behavior baseline.
3. `docs/age-guides/` — normative how-to (current-tense).
4. `docs/skills/` — method prompts (choose the approach).
5. `docs/logs/`, `docs/bugs/`, `docs/lessons/` — dated records. History never
   outranks a current-tense owner doc; it only explains how the current state
   was reached.

Chat and agent transcripts are never sources of truth (AGENTS.md Hard Rule 1).

## Conflict Resolution

- Same surface, conflicting facts: the more recently verified owner doc wins;
  fix the loser in the same change (Hard Rule 7) and log the correction.
- Owner doc vs guide: owner doc wins for behavior; guide wins for procedure.
- Dated record vs everything: the record describes its own date only.
- If you cannot decide, mark both facts with the conflict, pick the safer
  reading for protected areas, and record the open question in the plan.

## Stale-Docs Mode

If freshness in `project-context.md` is `stale`/`unknown`, research and draft
only; no product-behavior implementation until the baseline is re-established.

## Mechanical Check

`node tools/check-doc-ssot.mjs` reports potential duplicate-surface conflicts
as a warn summary. Warn output never blocks delivery; new conflicts it reports
about files you touched must be resolved or registered before closure.
