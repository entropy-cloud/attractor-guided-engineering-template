# Bug Diagnosis Prompt

Use this skill when the task is bug investigation and the failure is not yet explained by an obvious local defect.

This skill is for finding the real cause with a reproducible feedback loop before fixing code.

## Use When

- the bug report is real but the failing layer is unclear
- the symptom may be downstream of another subsystem
- the issue is intermittent, stateful, or timing-sensitive
- the first likely fix would otherwise be guesswork

## Do Not Use When

- the bug is already reduced to a clear one-line defect
- the task is mainly feature work, not diagnosis

## Required Inputs

- bug report or observed symptom
- relevant owner docs
- reproduction environment or closest available harness
- current verification commands

## Execution Pattern

1. Establish a tight feedback loop using the project real verification commands from `docs/context/project-context.md`.
2. Reproduce the failure and reduce it to the smallest reliable case.
3. List 3-5 falsifiable hypotheses.
4. Run targeted experiments that eliminate hypotheses quickly.
5. Add or update regression proof before the fix when feasible.
6. Land the smallest correct fix.
7. Re-run verification and remove temporary instrumentation.

## Output

- confirmed root cause
- rejected hypotheses and why they were rejected
- regression proof path
- residual risks or follow-up items

## Output

Record the confirmed cause and proof path as a bug-fix note under `docs/bugs/` following `docs/age-guides/bug-fix-writing.md` (identity-referenced naming; the fix itself lands in the delivering plan). If the diagnosis does not reach a confirmed cause, record the hypotheses tested and disconfirmed so far under `docs/analysis/` (`YYYY-MM-DD-HHmm-topic.md`) instead of leaving them in chat.
