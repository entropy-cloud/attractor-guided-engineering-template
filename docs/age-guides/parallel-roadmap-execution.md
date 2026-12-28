# Parallel Roadmap Execution (Fast Mode)

An opt-in amendment to `roadmap-goal-execution.md`. Use it **only when the user explicitly asks for fast/parallel roadmap execution**, optionally with a concurrency budget N. Without that request, the default serial loop applies unchanged. Nothing here weakens independence, verification, or delivery rules; parallelism replaces idle waiting between stages, never the actor separation.

## Core Principle: Independence Is By Actor, Not By Time

The serial loop's quality comes from role separation — `reviewer ≠ executor ≠ auditor`, cold-start dispatch, no self-acceptance — not from one-plan-at-a-time timing. Fast mode exploits this: any stage may process multiple plans in one dispatch, provided each plan keeps its independent actors and no agent plays two roles on the same plan.

## Allowed Concurrency

- **Stage pipelining across plans.** Plans occupy different stages simultaneously: while plan N executes, plan N+1 is under draft review and plan N+2 is being drafted. A stage's output feeds the next selection immediately; the coordinator never idles the whole pipeline because one plan is mid-stage.
- **Batch draft.** One agent may draft several eligible plans in one dispatch (each with its own phases, scope and acceptance), or several agents draft in parallel.
- **Batch review.** One independent reviewer agent reviews all pending drafts in one dispatch, returning a per-plan verdict (`Blocker | Major | pass`) with evidence. The review budget stays at most 2 rounds **per plan**, not per batch.
- **Batch closure audit.** One independent auditor audits multiple executed plans in one dispatch, provided it did not execute any of them and audits each plan's actual payload/diff separately.
- **Parallel execution — conflict-gated.** Two plans may execute concurrently only when **all** of the following hold: dependencies satisfied **and each dependency's delivery commit already merged back into the roadmap branch** — the plan's worktree is cut from, or rebased onto, a roadmap branch that contains them, so verify commands never run against a stale baseline; delivery file sets disjoint (checked against each plan's declared paths and the roadmap scope); no shared surface writes in the payload. Additionally, plans whose verify commands bind fixed ports or touch shared state outside their worktree serialize their verification runs even when their file sets are disjoint. Otherwise they serialize.
- **Cross-roadmap parallelism** follows `roadmap-goal-execution.md` unchanged: genuine concurrency belongs to different roadmaps, each in its own worktree.

## What Never Parallelizes

- Review and closure audit of the **same** plan against its execution — always different agents, even in batches.
- Roadmap checkbox ticks and `docs/logs/` appends — written **and immediately committed** by the coordinator on the roadmap branch checkout, one standalone shared-surface commit per acceptance, before any plan snapshot is taken; serially, single-writer, after acceptance. This is placement (b) semantics: in fast mode even gate-failed plans sharing the roadmap worktree use coordinator-side ticks, never a tick riding a plan commit. Plan worktrees never edit roadmap or log files, and plan commits never carry them (see Worktrees In Fast Mode). Subagents never edit shared surfaces directly.
- Delivery commits — one commit per accepted plan, issued serially by the coordinator. Delivery is the pipeline's serialization point; per-plan receipts (`--snapshot` fixed point, pass lines, `AGE-Plan` trailer) are unchanged.

## Worktrees In Fast Mode

The serial rule "plans within a roadmap serialize in one worktree" is replaced while fast mode is active:

- Each plan that executes concurrently gets its **own worktree and branch** cut from the roadmap branch: `../worktrees/<repo>-<roadmap-slug>-<plan-slug>`. One directory, one branch; never switch in place. A plan whose dependency merged after the cut rebases onto the roadmap branch before final verification.
- A plan's commit carries **only its declared delivery paths** (plan file + source + tests). Roadmap and `docs/logs/` files are never part of a plan commit in fast mode; because concurrent branches therefore touch disjoint files, merge-back in delivery order is conflict-free (fast-forward only for the first merge-back; later ones are ordinary merges that need no manual conflict resolution) — coordinator-side conflict handling remains only for genuine anomalies.
- The roadmap tick and the plan's closure log append live in the coordinator's standalone shared-surface commit on the roadmap branch, satisfying the tick-before-proof rule, while the plan's own commit carries only its declared paths — the snapshot digest converges because the roadmap file is not part of the plan payload at all.
- Plans that failed the conflict gate share the roadmap worktree and serialize, as in the default mode.
- `commit-plan.mjs --snapshot/--commit` runs inside the plan's own worktree and stages only its explicit paths, so whole-file ownership stays clean by construction.
- Lifecycle: split a plan's worktree and branch when that plan reaches `done` (after merge-back); split the roadmap worktree and its branch when the roadmap closes or goes dormant, per the git skill's worktree rules.

### Per-Worktree Dev-Server Port (mandatory in fast mode)

Every concurrently running dev server (app preview, monitor dashboard, e2e target) must bind a port derived from its own worktree, never a fixed one:

- Tool: `node tools/dev-port.mjs [--json] [startDir]` — resolves the worktree root (nearest `.git`/`pnpm-workspace.yaml` ancestor) and allocates a stable port: hash-derived preference, machine-level registry (`~/.age/dev-port-registry.json`) so a worktree keeps its port across restarts, and a live bind-probe so two worktrees never share a port. `AGE_DEV_PORT` overrides; `AGE_DEV_PORT_REGISTRY` relocates the registry.
- Wire servers to it: vite configs call `allocateDevServerPort` (async `defineConfig`) instead of hardcoding `port`; the mission-driver web dashboard does this already.
- Never attach an e2e run or a probe to another worktree's dev server. A shared long-running dev server receives every session's HMR edits, so the page under test is a moving target (geometry drift, half-applied module graphs) — verify against your own worktree's instance only.
- When a port is occupied by a stale server, free the stale server rather than overriding `AGE_DEV_PORT`; the override is for one-off conflicts, not a workaround for hoarded ports.


## Coordinator Scheduling Loop

The coordinator keeps a per-plan state table (`plan → stage ∈ {draft, review, execute, closure-audit, delivery, done}`) and each iteration:

1. Dispatch every dispatchable stage entry, up to the concurrency budget. **A user-specified budget always wins**, whatever its size (2, 4, 10 or more). Only when the user gave no number does the default apply: start at 4 and scale to whatever the dispatch channel sustains without rate limits or errors.
2. On each dispatch result, advance that plan's stage and immediately re-evaluate what became dispatchable.
3. After each acceptance, commit the roadmap tick and the plan's closure log as one standalone shared-surface commit on the roadmap branch, take that plan's snapshot in its worktree, then issue its delivery commit and merge it back in delivery order.
4. If the Read/Edit tools report that another agent changed the roadmap (the required read before a write differs, or an edit reports a conflict), re-read the **entire** roadmap and rebuild the eligible set from that read (the concurrent-roadmap-edit rule in `roadmap-goal-execution.md`). Routine selection needs no full re-read or recompute.

Keep the batched copyable instruction style of `roadmap-goal-execution.md`: one coordinator prompt runs the loop; stage workers (drafter, reviewer, executor, auditor) are cold-start subagents that never see the coordinator's chat.

## Degradation Rules

Reduce concurrency — never skip evidence — when any of these occurs:

- **Rate limits or provider errors** (429s, repeated timeouts): halve N; retry the failed plan's stage independently; other plans continue.
- **Failed review/audit** on a plan: that plan drops out of the pipeline for its fix round (round budget unchanged); unrelated plans keep their stage slots.
- **File-set overlap discovered after dispatch**: stop the later-dispatched plan's executor at the next boundary, discard its uncommitted worktree state and abandon its branch (any intermediate commits are discarded; no partial merge), serialize the two plans, and restart the affected stage from a fresh worktree cut taken after the earlier plan's delivery commit has merged back — do not merge concurrent edits to the same file.
- **Safety holds, cancelled scope, or credential issues**: hold only the affected plan; the pipeline continues around it.

When N settles at 1 for every remaining plan, fast mode has degenerated to the default loop; finish under `roadmap-goal-execution.md` rules.
