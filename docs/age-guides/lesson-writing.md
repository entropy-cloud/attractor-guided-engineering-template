# Lesson Note Writing Guide

## Purpose

Use `docs/lessons/` to record **durable, cross-session engineering rules** distilled from development work. A lesson preserves the full decision path — what someone (human or AI) initially judged, why that judgment was plausible, what evidence proved it wrong, and the decision rule that prevents repeating it. The value is not "what happened" (that is `docs/logs/`) nor "what was broken" (that is `docs/bugs/`) but **what a future session must do differently**.

This is a sibling guide to `docs/age-guides/bug-fix-writing.md`: a bug note records a live defect and its fix; a lesson needs no defect at all — it records a practice change, a tooling blind spot, or an API-semantics correction. One incident can produce both (the bug note for the defect, the lesson for the general rule).

## What Makes A Valuable Lesson

Write one when **all** of these hold:

1. **The wrong judgment was plausible.** Someone could honestly have made the same call again — the initial reading looked reasonable given the evidence available. If only carelessness caused the mistake, there is no rule to extract.
2. **A generalizable decision rule exists.** The correct behavior can be stated as a check that applies beyond the specific file/feature ("kernel cids are not DOM attributes", not "landing-bisheng uses cid 1"). Project-specific trivia belongs in reference docs, not lessons.
3. **Decisive evidence exists.** You can cite concrete artifacts — a failing command, a probe output, a count change — not impressions.
4. **Future sessions will encounter the pattern.** The triggering situation recurs (same tool, same gate, same API face).

Do **not** write a lesson for:

- defects caught by tests/lint/review in the same commit (no wrong judgment survived a gate);
- transient infra timing / load flakiness (no rule, only patience);
- design decisions already recorded in the plan or design doc (cite, don't duplicate);
- one-off fix details (bug note territory, if the defect qualified).

"No lesson" is a valid closure outcome — but it must be a considered one; record the assessment in the closing log entry.

## Naming And Registration

- Filename: `NN-<short-rule-statement>.md` where NN = current max number + 1 (`00` reserved if a guide lives in the directory). The slug states the rule, not the incident ("kernel-cid-is-not-dom-data-cid", not "wave10-bisheng-fix").
- Register the note in `docs/lessons/README.md` (one index line: number, link, one-line rule statement, date).

## Structure — Two Registers

Pick the register by how much of the wrong-path story has durable value:

### Detailed register (the wrong judgment is instructive)

Use when retracing the misjudgment helps a future reader recognize the pattern. Sections (in this order; a section may be merged with a note when the distinction carries no information):

1. `## Problem Context` — the recurring situation, with scope and dates.
2. `## Initial Judgment` — the wrong call, quoted as the judge would have made it.
3. `## Why It Looked Plausible` — the evidence available at the time; the honest reasons the call seemed right.
4. `## Why It Was Wrong` — the mechanism of the error, itemized.
5. `## Decisive Evidence` — concrete artifacts (commands, outputs, count deltas) that settled it; before/after where applicable.
6. `## Correct Decision Rule` — one paragraph, imperative, generalizable. This is the load-bearing section.
7. `## Preventive Checklist` — actionable checks for the next session that touches the area.
8. `## Related Files / Docs` — links to plans, logs, bug notes, sibling lessons.

### Compact register (only the rule matters)

Use when the incident is simple and the rule is self-evident once stated. Sections:

1. `## 场景` / `## Scenario` — what happened, briefly.
2. `## 根因` / `## Root Cause` — why it went wrong.
3. `## 正确做法` / `## Correct Practice` — what to do instead.
4. `## 判定规则` / `## Decision Rule` — the generalizable check, stated so it can be applied without re-reading the scenario.

Header front-matter line (`> Date:` / `> Severity:`) when the timing or blast radius matters.

In both registers: **state the rule as a check a future session can run, not as a war story.** Language follows the corpus already in the directory.

## Promotion Ladder

A lesson that keeps recurring is not re-written — it is promoted: repeated lesson → reusable prompt (`docs/skills/`) → check script (`tools/check-*.mjs`) when it keeps recurring. When writing a lesson, note in `## Preventive Checklist` whether promotion is already warranted; if the same rule appears in three or more lessons, the next occurrence starts the promotion instead of a fourth note.

## Anti-Patterns

- **War story without a rule** — the narrative is interesting but no decision rule survives; that is a log entry.
- **Rule without evidence** — assertions like "always do X" with no decisive artifact; a lesson without evidence will be argued with.
- **Restating a bug note** — the defect story lives in `docs/bugs/`; link it, do not duplicate it.
- **Project trivia as a lesson** — "component X uses flag Y" is reference material, not a lesson.
- **Vague prevention** — "be careful" is not a checklist item; each item must name a concrete check.
