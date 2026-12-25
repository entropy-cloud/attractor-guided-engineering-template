# Issue Writing

## Purpose

`docs/issues/` is the **unresolved-issue intake**: external tracker, monitoring, or customer reports, plus AI-discovered audit/test/log-analysis findings that still need triage. One independently triageable problem is one Markdown file. A bug note in `docs/bugs/` is different: it records completed, non-obvious regression knowledge and carries no live status.

## File And ID Contract

- Path: `docs/issues/ISS-NNNN-<slug>.md` (stable ID; zero-padded four-digit number; lowercase slug).
- Create `docs/issues/` only when the first real issue exists and register its role in `docs/index.md` Directory Roles.
- No `open/` or `closed/` subdirectories; no rolling `issues.md` summary ledger; no per-year partitioning.
- Issue IDs are allocated sequentially per repository and never reused. One issue file is the only editable record for that ID.

## Required Frontmatter Fields

```yaml
---
id: ISS-0001
title: Short problem statement
status: open
severity: major          # optional: critical | major | minor | low
source:
  kind: external         # external | auto-discovered
  via: monitor           # tracker, monitor, customer report, audit, test, log analysis, ...
  ref: LINK-123          # external reference, audit file, test run, or log path
  captured_at: 2026-12-25T10:00:00+08:00
observed: What actually happens, with anchor and evidence.
expected: What should happen, or the contract that is violated.
evidence: Quoted output, reproduction steps, file/test anchors, or links.
links: []
---
```

`links` lists related issues, work items, plans, bug notes, audits, tests, or external URLs. Add any project-specific fields only when an owner doc declares them. Every evidence path must resolve in the repository; mark illustrative paths with `<!-- doc-ref: example reason="illustrative path" -->` or a fenced `md example` block.

## Lifecycle And Status

`open → triaged → deferred → exited`

- `open` — captured and not yet adjudicated.
- `triaged` — disposition chosen; the routed carrier has been named.
- `deferred` — intentionally parked. The file records the concrete reopen trigger (event, threshold, or date).
- `exited` — the single terminal state. Write one disposition and the evidence once, then freeze the record:
  - `fixed` — fixed directly, with commit and test/verification evidence;
  - `routed → <roadmap work item | fixing plan>` — the named carrier owns progress from here;
  - `duplicate → ISS-NNNN` — point to the canonical issue;
  - `rejected` — with the reason.

`in-progress` and `fixed` are not statuses. There is no second ledger and no "rotated to history" copy: after exit the record stays in place, frozen. Route progress and completion live only at the carrier (roadmap checkbox or plan receipt), never mirrored back into the issue.

## Disposition And Carrier Rule

- **One carrier per finding.** An audit finding is recorded in `docs/issues/` only when no roadmap work item or fixing plan carries it. If a carrier already exists, point to it instead of opening a duplicate issue.
- Every open/triaged/deferred issue names its next action or its carrier in the body; an exited issue names exactly one terminal disposition with proof.
- `deferred` without a reopen trigger is invalid. Reopening edits `status` back to `open`/`triaged` and records why.
- External trackers remain the authority for their own status. Docs keep at most a read-only pointer (or a derived index under `docs/generated/`); never mirror an upstream status into an editable issue field.

## Relationship To Bugs And Analysis

- When an issue is fixed and the fix meets the bug-note bar in `docs/age-guides/bug-fix-writing.md`, write a separate note under `docs/bugs/` and link both records; the issue is not moved automatically.
- Investigation or comparison notes belong in `docs/analysis/`; complex clarification process records belong in `docs/discussions/`. Neither is an issue tracker.
- Machine-readable registries with schema + validator belong in `docs/registries/`, not in `docs/issues/`. Derived indexes/reports belong in `docs/generated/`.

## Example (illustrative)

```md example
---
id: ISS-0007
title: Checkout retry leaves duplicate reservation
status: routed
severity: major
source:
  kind: auto-discovered
  via: audit
  ref: docs/audits/2026/2026-12-25-checkout-audit.md
  captured_at: 2026-12-25T09:00:00+08:00
observed: Retry creates a second reservation row.
expected: Retry is idempotent.
evidence: "Reproduced in CheckoutRetryTest with two identical idempotency keys."
links: [M2-WI4]
---

Routed to roadmap work item M2-WI4. Progress lives at the roadmap checkbox.
```
