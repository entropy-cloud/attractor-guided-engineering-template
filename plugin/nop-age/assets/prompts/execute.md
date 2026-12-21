Execute the plan at {{PLAN_FILE}}. Complete **the entire plan**.

Steps:

1. Read the plan file at {{PLAN_FILE}} **completely**. Detect its format: a plan with a YAML `---` frontmatter block carrying `status:` is the **ledger (new) format**; a plan with a `> Plan Status:` line is the **legacy format**. The instructions below give both modes where they differ.
2. Determine which Phases still need work. A Phase is unfinished if it contains ANY `- [ ]` item. Do not rely on status text alone (legacy-format plans: a Phase whose `Status:` says `completed` but still has `[ ]` items is INCONSISTENT — treat it as unfinished and execute it). Execute every unfinished Phase, in order.
3. After completing each Phase:
   a. Run `{{testCmd}}` to confirm tests pass. If the change is cross-module, also run `{{typecheckCmd}}` (whole workspace) to catch downstream breakage.
   b. Tick every `[ ]` item in that Phase (items AND its Exit Criteria) to `[x]`. Legacy-format plans ONLY: also set that Phase's `Status:` line to `completed` — both must happen together or the Phase re-triggers on the next run. Ledger-format plans have no per-Phase status line: ticking the boxes IS the phase-completion signal (derived, never written). If a Phase item depends on external evidence you cannot produce in this repo (live lint probes, transitive dependency records, third-party state), tick it `[x]` anyway and add a one-line `successor: <plan-id> trigger:<text>` annotation on the same line — that records the handoff honestly without blocking this plan's closure.
4. After all Phases are complete:
   a. Do NOT write `completed` anywhere. Legacy-format plans ONLY: set `> Plan Status:` to `completed` (with real closure evidence). Ledger-format plans: completion is DERIVED — leave `status: active` in the frontmatter untouched; the downstream BUILD_VERIFY step records `## Verification` pass lines and the CLOSURE_AUDIT step records `## Closure` dispatch/accepted receipts, and the engine derives completion from them. Writing `completed` into a ledger plan is forbidden.
   b. Read the work item from the plan (ledger format: frontmatter `work-item:`; legacy: its `> Work Item:` label) and update the relevant roadmap/backlog file (e.g. `{{roadmapPath}}`) — dual mode: on a checkbox roadmap tick the work item `- [ ]` → `- [x]`; on a legacy roadmap change the work item's status suffix / table cell to `done`.

If execution is interrupted or fails, that is fine — the plan records its own progress ([x]/[ ]), so the next run resumes from the breakpoint.
Do not skip steps — execute every unfinished Phase completely.

Notes:

- Honor `AGENTS.md`: read it **completely** and follow the project's component contract, code conventions, and build artifact rules.
- After code changes, run `{{typecheckCmd}} && {{buildCmd}} && {{lintCmd}} && {{testCmd}}` before declaring a Phase done. Skip any empty command. These four MUST run sequentially — never parallelize build/test commands across multiple shells (Maven `target/` races, lock contention on `node_modules`, etc.).

---

## Output marker (both modes)

**Held-plan pre-check (do this first, before any work):** read the plan's frontmatter `status:` field. If it is exactly `status: held` (with a `hold:` reason), the plan is legally waiting on a human decision that you cannot make and no re-dispatch can change that. Do NOT execute phases, do NOT run verification commands, do NOT append notes — emit the `held` marker (below) immediately with a one-line reason quoting the `hold:` value. Only proceed with normal execution when `status:` is `active` (a human unlock flips held→active).

Your output MUST end with exactly one `<AI_STEP_RESULT>pass</AI_STEP_RESULT>`, `<AI_STEP_RESULT>fail</AI_STEP_RESULT>`, or `<AI_STEP_RESULT>held</AI_STEP_RESULT>` marker (`pass` = all phases executed and green; `fail` = execution blocked or tests red; `held` = plan frontmatter is `status: held` awaiting a human decision).

---

## Performance/optimization plans (apply when the plan changes code for speed, allocation, or latency)

These disciplines exist because three failure shapes recur across projects: polluted measurements creating fake regressions/acceptances, equivalence tests whose expected values cannot be proven to predate the change, and stale build artifacts faking byte-identity. Apply them whenever the plan's exit criteria involve numbers (ns/op, wall time, allocation bytes, heap):

1. **Paired, same-window measurement.** Wall-clock/throughput numbers are only comparable back-to-back in the same machine-load window. Measure BEFORE (construct it via a stash/worktree round-trip if code is already changed), then AFTER, immediately. Allocation counts and profiler chain attribution are load-insensitive and may be sampled separately. If the machine is busy, label wall-clock readings as "polluted upper bound" and judge pass/fail on paired deltas plus reproduction across several readings — never compare across different load windows.
2. **Capture expected literals at the pre-change HEAD.** Any characterization/golden test that pins output shape (AST dumps, emitted text, SHA digests, row ordering) must have its expected values captured from the code BEFORE the change (stash round-trip or temp worktree), and the capture point noted in the test or plan. This is what lets an auditor independently re-run the test against the old HEAD to trust the pin.
3. **Identity claims need a clean build face.** Byte-identity/SHA/golden checks are only as trustworthy as the compiled artifacts: serialize builds (never two builds of the same workspace concurrently), force clean recompilation on both sides when a prior concurrent or incremental build is suspected, and for single-module test commands that depend on changed upstream modules, build through the reactor (`-pl <module> -am` in Maven terms) rather than resolving stale local-repository snapshots.
4. **Parser/grammar equivalence.** If the plan modifies a grammar (removing/moving alternatives, re-layering): first dump the generator's actual precedence assignment for the affected rules; keep an oracle transcription of the old chain or old outputs; add root-operator + associativity pins BEFORE changing; and assert both parse modes (e.g. fast SLL vs full LL) produce identical trees.
5. **Prefer resident gates over one-off probes.** When a plan verifies a permanent invariant (corpus digest, output identity), land it as a small deterministic test in the regular verify surface, not just a script run.
