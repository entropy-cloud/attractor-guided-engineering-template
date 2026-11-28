# Parallel Roadmap Execution (Fast Mode)

An opt-in amendment to `roadmap-goal-execution.md`. Use it **only when the user explicitly asks for fast/parallel roadmap execution**, optionally with a concurrency budget N. Without that request, the default serial loop applies unchanged. Nothing here weakens independence, verification, or delivery rules; parallelism replaces idle waiting between stages, never the actor separation.

## Core Principle: Independence Is By Actor, Not By Time

The serial loop's quality comes from role separation — `reviewer ≠ executor ≠ auditor`, cold-start dispatch, no self-acceptance — not from one-plan-at-a-time timing. Fast mode exploits this: any stage may process multiple plans in one dispatch, provided each plan keeps its independent actors and no agent plays two roles on the same plan.

## Allowed Concurrency

- **Stage pipelining across plans.** Plans occupy different stages simultaneously: while plan N executes, plan N+1 is under draft review and plan N+2 is being drafted. A stage's output feeds the next selection immediately; the coordinator never idles the whole pipeline because one plan is mid-stage.
- **Batch draft.** One agent may draft several eligible plans in one dispatch (each with its own phases, scope and acceptance), or several agents draft in parallel.
- **Batch review.** One independent reviewer agent reviews all pending drafts in one dispatch, returning a per-plan verdict (`Blocker | Major | pass`) with evidence. The review budget stays at most 2 rounds **per plan**, not per batch.
- **Batch closure audit.** One independent auditor audits multiple executed plans in one dispatch, provided it did not execute any of them and audits each plan's actual payload/diff separately.
- **Parallel execution — conflict-gated.** Two plans may execute concurrently only when **all** of the following hold: dependencies satisfied; delivery file sets disjoint (checked against each plan's declared paths and the roadmap scope); no shared surface writes in the payload. Otherwise they serialize.
- **Cross-roadmap parallelism** follows `roadmap-goal-execution.md` unchanged: genuine concurrency belongs to different roadmaps, each in its own worktree.

## What Never Parallelizes

- Review and closure audit of the **same** plan against its execution — always different agents, even in batches.
- Roadmap checkbox ticks and `docs/logs/` appends — the coordinator applies them serially, single-writer, after acceptance. Subagents never edit shared surfaces directly.
- Delivery commits — one commit per accepted plan, issued serially by the coordinator. Delivery is the pipeline's serialization point; per-plan receipts (`--snapshot` fixed point, pass lines, `AGE-Plan` trailer) are unchanged.

## Worktrees In Fast Mode

The serial rule "plans within a roadmap serialize in one worktree" is replaced while fast mode is active:

- Each plan that executes concurrently gets its **own worktree and branch** cut from the roadmap branch: `../worktrees/<repo>-<roadmap-slug>-<plan-slug>`. One directory, one branch; never switch in place.
- Plans that failed the conflict gate share the roadmap worktree and serialize, as in the default mode.
- `commit-plan.mjs --snapshot/--commit` runs inside the plan's own worktree and stages only its explicit paths, so whole-file ownership stays clean by construction. Merge order back into the roadmap branch is the delivery order; conflicts are resolved by the coordinator at merge time, per the git skill's rules.

## Coordinator Scheduling Loop

The coordinator keeps a per-plan state table (`plan → stage ∈ {draft, review, execute, closure-audit, delivery, done}`) and each iteration:

1. Dispatch every dispatchable stage entry, up to the concurrency budget. **A user-specified budget always wins**, whatever its size (2, 4, 10 or more). Only when the user gave no number does the default apply: start at 4 and scale to whatever the dispatch channel sustains without rate limits or errors.
2. On each dispatch result, advance that plan's stage and immediately re-evaluate what became dispatchable.
3. Apply shared-surface ticks/appends serially after each acceptance, then issue that plan's delivery commit before considering it `done`.

Keep the batched copyable instruction style of `roadmap-goal-execution.md`: one coordinator prompt runs the loop; stage workers (drafter, reviewer, executor, auditor) are cold-start subagents that never see the coordinator's chat.

## Degradation Rules

Reduce concurrency — never skip evidence — when any of these occurs:

- **Rate limits or provider errors** (429s, repeated timeouts): halve N; retry the failed plan's stage independently; other plans continue.
- **Failed review/audit** on a plan: that plan drops out of the pipeline for its fix round (round budget unchanged); unrelated plans keep their stage slots.
- **File-set overlap discovered after dispatch**: stop the later-dispatched plan's executor at the next boundary, serialize the two plans, restart the affected stage — do not merge concurrent edits to the same file.
- **Safety holds, cancelled scope, or credential issues**: hold only the affected plan; the pipeline continues around it.

When N settles at 1 for every remaining plan, fast mode has degenerated to the default loop; finish under `roadmap-goal-execution.md` rules.
