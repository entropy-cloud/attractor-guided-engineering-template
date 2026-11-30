# Development Log Writing Guide

Development log entries are organized by date, with one file per day.

## Purpose

Each daily log captures **process information that plans, baselines, and commit
messages do not carry**. The quality bar: after reading the logs, plans, and
baselines, an agent (or human) should **not need to dig through git history** to
understand why the work evolved the way it did. Commit messages describe the
change itself; logs describe the people, contention, failures, and decisions
behind it.

## What An Entry Should Capture

In descending order of value:

1. **Human interventions and decisions** (highest value) — owner directives or
   rulings (quote or faithfully summarize), scope changes, direction vetoes,
   "do not do this / revert / switch approach" decisions and their reasons.
   Plans record the conclusion; only the log records who changed the direction,
   when, and why.
2. **Failure and retry arcs** — what was tried, why it failed, how that was
   discovered, what it became; disproven hypotheses (including why they looked
   plausible at the time). Plans record the path that worked; dead ends are
   valuable precisely so the next session does not re-walk them.
3. **Major design pivots / adjudications** — findings that change the direction
   of later work (structural impossibility, "this requires a different
   mechanism", a metric/baseline correction). Once a stable conclusion is
   promoted into a normative doc (architecture/design), the log keeps only a
   pointer plus the key evidence line or two — do not duplicate the promoted
   text.
4. **Cross-session / cross-line coordination** — parallel-session contention
   and how it was handled, ID collisions, locks, handoff conditions, items that
   need human coordination (who must decide).
5. **Environment / machine-specific facts** — machine-local phenomena (path
   overwrites, stale locks, quota, time-sensitive behavior) that git and plans
   cannot reconstruct.
6. **External interaction receipts** — cross-machine transfers, upstream
   deliveries, external service checks (checksums, ancestry verification,
   version provenance) — one-time facts not reconstructible from the repo.

## What Not To Capture

- **Duplication of plans/roadmaps** — goals, deliverable lists, acceptance
  gates, result tables. A log entry may only contain increments the plan does
  not have. Restating the same fact in both places is redundancy.
- **Machine-reproducible number streams** — per-case pass tables, metric
  readouts, line diffs. The authoritative record lives in baselines/artifacts;
  the log keeps at most a one-line conclusion plus a pointer.
- **Commit-message duplication** — the commit message describes the change;
  the log describes the process around it. Duplicating either side is waste.
- **Narration without a conclusion** — commands run, round numbers tried.
  Unless it forms a failure arc or a decision, keep it to one line or skip it.

If a day produced **no increments of the kinds above, write no entry** — an
empty day is not a defect.

## Rules

- **One file per day** - all work on the same day goes into the same file
- **Append new entries** - add new `### YYYY-MM-DD` sections at the top of the file (reverse chronological)
- **Keep entries short** - prefer bullet points, link to main docs or code paths
- **Not source of truth** - this is lightweight context, not normative architecture
- **Link to real docs** - when referencing a design decision, link to the
  architecture doc or code path; evidence pointers make the entry verifiable
- **Treat log files as append-only history** - file length alone is not a defect; do not flag daily logs just because they grow beyond the active-doc size guideline

## Relationship To Roadmaps And Plans

- **Logs are never partitioned by roadmap, milestone, or work item.** The only
  key is the date: `docs/logs/{year}/{month}-{day}.md`. Multiple roadmaps and
  multiple plans produced on the same day share that one file.
- Who carries what:
  - **roadmap** = work-item checkboxes and ordering (the only status channel);
  - **plan** = execution contract, deliverables, closure gates, the final
    technical narrative;
  - **log** = process increments the two above do not carry (human
    interventions, failure arcs, pivots, coordination, environment facts,
    external receipts).
- Therefore a log entry must **never restate a plan's deliverables or a
  roadmap's progress**. When a plan closes the log may note only the
  increments around it; when there are none, write nothing for that plan.
- If several lines ran the same day, prefix bullets with the line name
  (`- [coverage-80] ...`, `- [agent-service] ...`) inside the same daily file.

## Path Convention

- `docs/logs/{year}/{month}-{day}.md`

## Entry Format

```markdown
# Development Log - YYYY-MM-DD

### YYYY-MM-DD

- Human decision / intervention: ...
- Failure arc: tried X -> failed because Y -> became Z.
- Pivot: ... (promoted to `docs/architecture/xxx.md`; key evidence: `src/foo/bar.ts:42`)
- Coordination: ...
- Next step: ...
```

## Adding A New Entry

1. Open `docs/logs/{year}/{month}-{day}.md` (create it if it does not exist)
2. Add a `### YYYY-MM-DD` section at the top, before any existing entries
3. Write the new bullets (increments only — see What To Capture above)
4. If the day already has earlier entries, append after a blank line separator
