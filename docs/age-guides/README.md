# AGE Guides Index

All **AGE workflow and record-format guides** live here. They are the normative method for running the AGE loop (roadmap → plan → execution → review/audit → written records); they are project-independent and carry no history.

Project technical standards and owner docs live under `docs/architecture/` — the template baseline puts `coding-conventions.md` there, and consumer projects add their language guides and package/naming standards there too.

Before doing any of the following, read the matching guide first — `AGENTS.md` Task Routing points here.

| You are about to... | Read |
| --- | --- |
| place/names any document, or wonder where a file belongs | `doc-organization.md` |
| write or update a roadmap | `roadmap-authoring.md` |
| execute requirement → roadmap → goal-directed delivery | `roadmap-goal-execution.md` |
| run roadmap execution in explicit fast/parallel mode | `parallel-roadmap-execution.md` (+ `roadmap-goal-execution.md`) |
| write, execute, review, or close a plan | `plan-authoring-and-execution.md` |
| run a document audit, draft review, or closure audit | `audit-execution.md` |
| hand off a non-trivial change (pre-flight self-check) | `change-handoff-checklist.md` |
| after a change lands, sync repo memory | `doc-maintenance-checklist.md` |
| synthesize requirements from raw input | `requirements-synthesis.md` (+ `input-processing.md`) |
| record a requirement clarification discussion | `discussion-writing.md` |
| write a bug-fix note | `bug-fix-writing.md` |
| record or triage an unresolved issue | `issue-writing.md` |
| distill a durable lesson | `lesson-writing.md` |
| write the daily dev log | `log-writing.md` |
| record manual/exploratory testing | `testing-writing.md` |
| follow the default development workflow end to end | `application-development-workflow.md` |

## Adding A Guide

New AGE guides follow the same rules as any normative doc: stable name, present tense, no changelog. Add the row here and (if task-relevant) a row in `AGENTS.md` Task Routing in the same change. If the document is instead a project technical rule, it belongs under `docs/architecture/`.
