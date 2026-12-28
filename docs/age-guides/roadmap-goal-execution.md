# Roadmap-Led Goal Workflow

## Start With A Task

For substantial work, use **requirement → roadmap → plan → independent execution → independent acceptance → one local delivery commit → next item**. Small low-risk tasks keep the no-plan path in `plan-authoring-and-execution.md`. When the user explicitly asks for fast/parallel execution, `parallel-roadmap-execution.md` amends this guide's serialization rules; independence and delivery rules are unchanged.

1. Fill the project context's real verification commands and settle the requirement/owner baseline.
2. Put work items in a roadmap with stable WI ids, dependencies, deliverables and acceptance criteria. Implementation, research, audit, experiment and decision work all belong here: research can deliver an evidence-backed recommendation rather than code.
3. Give one coordinator one execution home for the roadmap. It selects one eligible item and drafts a 2–6-phase plan. An independent draft reviewer accepts it; an independent executor implements it; a different closure auditor accepts the result. Record the actual dispatched actors.
4. On acceptance, perform the ordinary roadmap completion update and local delivery below. Continue from the resulting updated worklist, respecting dependencies; when it is empty, produce the roadmap completion summary.

**Selection comes from the roadmap, not from a previous plan.** At each selection, read the current roadmap *worklist* and choose an unchecked work item whose dependencies are satisfied. The plan's `work-item` is that WI id. A plan's Deferred / Next-tap, a delivery row's "next batch" suggestion, and any W-numbered batch are evidence, not by themselves eligible work: they become selectable only after the roadmap contains them as a WI. If a plan's `work-item` is not a current roadmap WI, stop and fix the dispatch instead of continuing the chain; plan-status reporting a nonempty work-item does not establish eligibility.

## Working With A Host Goal

Goal is a **host capability**, not a universal CLI installed by AGE. Use your host's documented goal/continuation entry point, or ask an interactive agent to coordinate the loop. Minimum host capability: dispatch a subagent that cannot see the coordinator's chat (cold start), and obtain its session id for the plan receipt grammar. If the host cannot provide independent actors, keep the plan open and report the blocker — do not self-accept (see `plan-authoring-and-execution.md`, Independent Execution And Independent Audit).

Copyable coordinator instruction:

```text
Follow AGENTS/context and the requirement. Use the roadmap as the worklist;
choose one eligible item at a time. Include research/audit/decision work when
it has a concrete deliverable. If the Read/Edit tools report that the roadmap
changed, re-read the whole roadmap before continuing. A plan's next-tap is not
a work item unless the roadmap contains it. Dispatch independent draft review,
execution
and closure audit. Use built-in Read/Edit/Write tools for roadmap/plan content.
Keep the selected plan's identity, scope and acceptance fixed. On acceptance,
update the roadmap normally, then deliver that plan once using commit-plan.
Use the resulting updated worklist for the next selection or empty-queue
decision. Handle conflicts reported by the built-in tools; preserve other edits.
Stop on failed acceptance/delivery or safety holds, and report the blocker.
```

Humans and other agents can add/reorder pending items while implementation continues. AI can refine pending work within the approved objective/autonomy/budget, with evidence and rationale; preserve dependencies and business acceptance authority. An added investigation or reordered pending audit takes effect at the next selection, without restarting implementation or replacing an in-flight prompt. **If the Read/Edit tools report that another agent changed the roadmap** — the required read before a write shows different contents, or the edit reports a changed-file conflict — re-read the **entire roadmap**, not only the diff or another agent's summary, before continuing, and rebuild the eligible set from that fresh read. This applies in both serial and fast mode and to edits made while a plan is in flight. A routine selection does not require a full re-read or recompute; the normal read-modify-write path is the detection point. Current-item scope/acceptance changes need explicit reconciliation; cancellation, credentials or protected-scope issues can require a hold.

Task-document content access uses built-in Read/Edit/Write-class tools and their existing conflict feedback, not shell/script document writers or the legacy status setter. The normal read-modify-write completion update is sufficient; no periodic full reread, revision/CAS check or custom synchronizer is needed. A complete re-read is required only when the tools report the concurrent-edit condition above. Validators may internally parse documents and emit results, but do not finalize task documents for the agent.

### Backend Boundary

Engine-style backends (batched plan drafting, run-scoped session handles reused across steps, engine terminal state as completion) are **not equivalent** to this single-plan coordinator contract without separately arranged independent actors and delivery; engine step names alone never provide independent audit. `tools/` refers to this repository's root `tools/` directory — the standalone helpers are the only execution machinery here.

## Standalone Plans And Checks

No engine is required. Put a roadmap plan under `docs/plans/<slug>/`; use its slug as `mission` and `M<n>-WI<n>` as `work-item`. A qualifying roadmap-free task uses `docs/plans/standalone/`, `mission: standalone`, `work-item: local:<stable-task-id>`. These local bindings do not extend the engine schema.

Every consumer delivery plan declares explicit, nonempty `verify: [keys]` and maps each key to an exact real command in its prerequisites/project context. For example, `verify: [test]` can bind `node --test test/*.test.mjs` in a consumer whose tests actually live there. Run those commands and record their results; no mission defaults are assumed.

```bash
node tools/plan-status.mjs --list
node tools/plan-status.mjs --unfinished
node tools/plan-status.mjs --check docs/plans/<slug>/<plan>.md
```

`--check` checks receipt pairing and declared independence, not Git delivery. An in-flight plan can pass it while reporting **not delivery-ready**. Shared `consumer-ledger.mjs` derives `deliveryReady` from legal nonempty Phase checkboxes, explicit successful verification and latest paired review/audit acceptance, with reviewer ≠ auditor and executor ≠ auditor. Actor provenance comes from coordinator dispatch/execution records; text/session ids are evidence, not authentication. Missing actors block automatic delivery. There is no solo self-acceptance fallback.

`rawStatus` remains visible. Historical explicit `completed` alone is not proof; engine completed shortcuts and mission-default verification differ from this consumer check. Inventory does not reopen or enqueue historical records. New plans keep `status: active` and derive acceptance; held/cancelled/superseded/deferred are not deliverable.

## Roadmap Execution Worktrees

Each active roadmap executes in its own dedicated worktree: `../worktrees/<repo>-<roadmap-slug>` bound to one branch, per the repo's git discipline (one directory, one branch; never switch in place). The main checkout stays untouched by roadmap execution.

- **Plans within a roadmap serialize.** The coordinator dispatches one executor at a time into the roadmap's worktree; genuine concurrency belongs to different roadmaps, each in its own tree. Uncommitted changes inside a worktree therefore always belong to one plan at a time.
- **Delivery runs in the worktree.** `commit-plan.mjs --snapshot/--commit` runs inside the worktree and stages only its explicit paths — whole-file ownership stays clean by construction.
- **Shared surfaces and the worktree checkout.** Roadmap checkbox ticks and `docs/logs/` appends are cross-roadmap shared surfaces and are serialized — never edited concurrently from two worktrees. There are exactly two legal placements for a tick, mutually exclusive per delivery: (a) **tick in the worktree's roadmap checkout** when the tick is part of the plan's payload (then `--commit`'s explicit paths carry it, and the digest exemption covers the selected WI's checkbox); (b) **tick in the main checkout** for ticks belonging to other roadmaps' shared-surface maintenance — those are never staged by this plan's commit. `docs/logs/` appends follow the same rule: an append belonging to this plan's closure lands in the worktree and rides the plan commit; all other appends land in the main checkout. If a worktree commit is rejected for swept-in unrelated content, isolate it into its own commit or hold delivery — the helper rejects mixed ownership, there is no "admit and declare" path.
- **Lifecycle.** Split the worktree and its branch together when the roadmap closes or goes dormant, per the git skill's worktree rules.

## One Accepted Plan, One Commit

The coordinator calls the helper after independent acceptance, never from a Git hook. Work-item acceptance and its roadmap tick precede delivery; the plan's own commit is a subsequent next-selection gate, not a Phase prerequisite.

Before final verification, finish the payload, Phase ticks, log and other owner updates. Record execution in `## Execution` as `- Executor: <actual-session-id>` from the coordinator's dispatch. Review the diff for ownership, then request a read-only snapshot of **explicit files** (include the plan, roadmap/log if changed, source and tests):

```bash
node tools/commit-plan.mjs --snapshot docs/plans/<slug>/<plan>.md -- docs/plans/<slug>/<plan>.md src/example.mjs test/example.test.mjs
```

The command emits `- payload <sha256> base=<commit> paths=["..."]`. Record it in `## Verification` with the built-in edit tool. After running verification, append `- pass <key> <runId> exit=0 payload=<sha256>`. The independent auditor inspects the actual payload/diff and whole-file ownership, records the latest same-id dispatch/acceptance in `## Closure`, and includes `payload=<sha256> ownership=whole-files` in its accepted conclusion. Review receipt grammar is in `plan-authoring-and-execution.md`.

Snapshot procedure (follow it in this order; each step exists because skipping it has caused a rejected delivery):

1. **Finalize the roadmap tick before the first snapshot.** The digest normalizes the selected WI's checkbox state, so a tick landing before or after the snapshot both converge — this step is a process discipline, not a digest requirement: the tick is an acceptance fact that must exist before proof is recorded, and finalizing it first removes one moving part from the fixed-point loop in steps 2–3.
2. Take the snapshot, record the payload line, then substitute the hash into the plan's pass/accepted lines. The digest normalizes any `payload=<hash>` value and exempts receipt continuation lines, so the substitution itself cannot change it; exemption still depends on each receipt keeping its exact shape (see the receipt-line pitfalls in `plan-authoring-and-execution.md`).
3. **Re-run `--snapshot` and confirm the digest is unchanged before committing.** If it changed, some covered line was edited after the snapshot: run `--snapshot --explain` to list per-path digests and flag receipt-like lines that are not exempt, fix that line, and repeat.
4. If delivery is rejected with `paths must name exactly changed delivery files`, shared log/roadmap content has already landed with an earlier commit: re-snapshot with only the actually-changed paths and update the proof line's `paths=` accordingly.

**Shared-surface discipline**: `docs/logs/` and the roadmap are append/tick surfaces shared across concurrent plans. A commit staged from the worktree sweeps in whatever other plans appended meanwhile. Either serialize shared-surface writes across in-flight deliveries, or verify the swept-in content belongs to accepted work — but the helper still rejects mixed ownership regardless of justification: isolate the unrelated content into its own commit or hold delivery.

Only this plan's Verification pass/payload lines, Closure receipt lines and their continuation lines, blank plan lines and the selected roadmap checkbox tick are excluded from the payload digest, and any `payload=<hash>` value is normalized. Other plan prose and other pending roadmap edits remain covered. This permits final acceptance metadata without a self-referential hash/second commit. Finalize other text before verification; product/scope changes require renewed verification and acceptance. Helpers emit results but do not write plan/roadmap content.

```bash
node tools/commit-plan.mjs --commit docs/plans/<slug>/<plan>.md --message "feat(example): deliver accepted result" -- docs/plans/<slug>/<plan>.md src/example.mjs test/example.test.mjs
```

Use exactly the reviewed paths. The commit message follows the `nop-git` skill's message format: conventional-commit subject naming the delivered outcome with the work-item id when one exists, a body carrying the why/scope/boundary information a later reader needs, and the `Verification:` line for the plan's gate results. The helper checks acceptance/current payload, stages those files, runs a normal local commit with hooks, and adds `AGE-Plan: <repo-relative-plan-path>`. It rejects unrelated staged content, partial/mixed ownership, unsafe/ignored/scratch/secret-like paths and symlinks. It cannot infer arbitrary secrets or ownership from source text: the auditor's whole-file review matters. If a shared file also contains unrelated human pending work, do not approve its whole-file ownership; isolate it explicitly or hold delivery, preserving that work.

On retry, a matching unique trailer/path set/content reports already delivered rather than creating another commit. Changed content is a blocker. A hook/commit failure stops the coordinator; own task files may remain staged, and a hook mutation can leave a commit requiring manual reconciliation. No automatic reset/stash/amend, hook bypass or push occurs. Fix the cause and renew evidence when the payload changes. Inspect the returned Git receipt without writing its hash back into the plan.
