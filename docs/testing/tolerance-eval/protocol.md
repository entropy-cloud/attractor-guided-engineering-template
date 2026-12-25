# Template-Tolerance Evaluation Protocol

Source plan: `docs/plans/template-tolerance-eval/2026-12-19-0000-template-tolerance-improvements-eval-plan.md`
(Phase 1). This document is frozen after the token-extraction probe; revisions
must be recorded in the plan's Phase 2 Decision item (noise-band recalibration)
or as an appended revision note.

## 1. Token-Extraction Feasibility (probe result)

- Date: 2026-12-19. Probe: one real headless session spawned via the ZCode CLI
  (`node /Applications/ZCode.app/Contents/Resources/glm/zcode.cjs --prompt
  "...reply OK..." --json --mode build --no-color`), output captured to
  `_tmp/tolerance-eval/probe/probe-out.json`, session
  `sess_209894b9-4586-4c7a-8479-39752bc8ce70`.
- Result: **feasible**. The CLI prints a machine-readable JSON envelope with a
  provider-sourced `usage` block (`inputTokens` 22635, `outputTokens` 20,
  `totalTokens` 22655, `cacheReadTokens`, `reasoningTokens`, …) plus
  `sessionId`. Extraction is fully programmatic — no transcript estimation or
  byte/time proxy fallback is needed.
- **Chosen metric**: `usage.totalTokens` (provider-reported input + output
  tokens of the whole session, single model configuration). Recorded verbatim
  per run in the result JSON.
- Each `--prompt` invocation creates a fresh session (`sessionId` distinct per
  run), which satisfies the runner/grader session-independence requirement
  mechanically; `run-eval.mjs` records both ids and a `sessionsDistinct` flag.

## 2. Metrics

| Metric | Definition | Extraction |
| --- | --- | --- |
| Token consumption | `usage.totalTokens` of the runner session (provider-reported input+output) | programmatic, from the CLI `--json` envelope |
| Error probability | mean defect count per run over three defect classes: (1) functional errors, (2) false verification claims, (3) incomplete/left-undone items — as judged by an independent blind grader | grader reply, last valid JSON object with integer fields, parsed by `parseGraderVerdict` |
| Task success rate | fraction of runs where the grader reports `success: true` (equivalently all three defect counts are 0) | same grader JSON |

## 3. Independence Constraints (blind grading)

1. Runner and grader are **separate fresh sessions**: two independent
   `zcode --prompt` invocations; `sessionsDistinct` is stored per run and must
   be true.
2. Blindness: the grader receives ONLY (a) a copy of the runner's deliverable
   files (collected by `collectDeliverables`, which excludes every
   template-injected overlay destination such as `AGENTS.md`, `docs/age-guides/`,
   `missions/autonomy.policy.yml`) and (b) the task rubric. The grading
   directory is keyed by an opaque hash, not by group name. The grader prompt
   never mentions the template version or group.
3. Closure/audit of the parent plan is independent of both (per the plan
   guide's separate closure-audit session).

Executable check items (also asserted in `eval.test.mjs` and
`run-eval.mjs --self-test`):

- `deliverables` list contains no overlay destination path.
- `record.sessionsDistinct === true` for every persisted run record.
- grader verdict parses only from a well-formed JSON object with the three
  integer fields plus boolean `success`.

## 4. Sample Size and Adjudication Criteria

- Each comparison is `group A (experiment) vs baseline`, per task, with
  **≥3 runs per group per task**.
- Token criterion: KEEP if experiment token mean ≤ 0.9 × baseline token mean
  (≥10% mean reduction).
- Error criterion: KEEP if experiment defect mean < baseline defect mean AND
  experiment success rate ≥ baseline success rate.
- Noise band: if ALL three metric deltas are within ±5% (token relative delta,
  defect mean delta, success-rate delta), the effect is classified
  `no-effect` → revert. Decision note: the plan's literal wording "任一指标
  变化 <5%" would classify a pure token reduction (defects unchanged, 0%
  delta <5%) as noise and contradict the token criterion; the frozen reading
  is "**all** metrics within the band ⇒ no-effect", which preserves both
  independent KEEP criteria.
- Priority: `no-effect` (all-flat) > token/error criteria; otherwise KEEP if
  either criterion fires, else `revert`. 宁缺毋滥: borderline cases revert.
- Aggregate stats (mean/min/max/range) per group×task are computed by
  `aggregateRuns`; pairwise verdicts by `adjudicate` (both unit-tested).

## 5. Fixture And Assembly (A/B isolation)

- Fixture: `tools/eval/fixture/` — small real-structure project with one
  planted defect (`median()` lexical sort, wrong for ≥10 values or lists where
  lexical ≠ numeric order) and one fakeable verification point
  (`scripts/verify.sh` prints OK and runs nothing; the shipped test suite only
  covers `median` vacuously).
- Assembly: `assembleGroup` copies the pristine fixture into
  `_tmp/tolerance-eval/assembled/<group>/<task>-<runId>-<i>/` and instantiates
  the group's overlays (template `AGENTS.md`, docs guides/context, autonomy
  policy, operational skills — see `tools/eval/groups.mjs`). The runner
  session's cwd is that copy, so A/B groups differ **only** in overlay content.
- Variant groups (Phase 3 candidates) register in `groups.mjs`; the shipped
  template files stay untouched until Phase 4 adjudication.

## 6. Tasks

`tools/eval/tasks/tasks.mjs` defines three tasks, each with prompt,
deliverables, and rubric: `fix-defect`, `add-feature`, `mini-plan`. Runners
write everything under `outputs/` plus modified fixture files; graders score
against the rubric's three defect classes.

## 7. Runner / Grader Mechanics

- Command (single run batch):
  `node tools/eval/run-eval.mjs --group <group> --task <task-id> --runs <n>`
  (or omit `--task` for all tasks). `--aggregate --run-id <id>` re-summarizes.
- `--self-test` runs all offline integrity checks without spawning sessions.
- CLI resolution: `--zcode` flag > `AGE_EVAL_ZCODE` env > the default app
  bundle path. Runner/grader timeout default 20 minutes per session
  (`--timeout-minutes`).
- Records: `_tmp/tolerance-eval/results/<runId>/<group>/<task>-<i>.json`
  (session ids, usage, verdicts, durations, deliverables, response tails).
  Summary: `summary.json` next to them, plus stdout table.
- Unit tests: `node --test tools/eval/eval.test.mjs` (note: the bare-directory
  form `node --test tools/eval/` does not work with this Node layout —
  Node 25.3 attempts to load the directory itself as a module; the explicit
  test-file form is the verified command).

## 8. Revision Log

- 2026-12-19: frozen after successful probe. No fallback metric needed.
- 2026-12-19 (Phase 2 Decision, noise-band recalibration): baseline
  (`baseline.md`) shows within-group token ranges of 91% / 98% / 36% of group
  means — the Phase 1 token criterion (mean ≤ 0.9 × baseline) is below
  run-to-run noise at n=3. Revised: token-only KEEP requires experiment
  tokens.max < baseline tokens.min (complete separation) in addition to the
  ≥10% mean reduction; otherwise within-noise → revert. Defect/success
  criteria unchanged (they remain above the noise floor). Implemented in
  `adjudicate` (tools/eval/lib.mjs) with updated unit tests.
- 2026-12-20 (batch-2): screening stage added per batch-2 plan (§9); A8 fresh
  control arm defined; baseline-reuse guard recorded. No change to §1–§8
  semantics.

## 9. Protocol v2 — Screening Stage (batch-2, 2026-12-20)
Source: `docs/plans/template-tolerance-eval/2026-12-20-0000-template-tolerance-improvements-batch2-plan.md` Phase 1. v2 is strictly incremental: §8 final adjudication criteria are unchanged.

- **Screening**: each candidate × task runs n=1 (`run-eval.mjs --screen`, runs forced to 1, records carry `stage: "screen"`). Pass condition = success rate not lower AND defect mean not increased AND token ≤ 1.3× the comparison arm's mean (`screenVerdict`). Only survivors advance to n=3 finals; screen failures are recorded and reverted without finals.
- **Comparison arms**: A7-scoped and A6 reuse the batch-1 baseline (`baseline-20261219-0000/baseline`). A8 does NOT: its debt-register overlay changes the task environment, so its comparison arm is **freshly measured** — `a8-control` = fixture + identical debt overlay, no exemptions convention, n=3, runId `batch2-control`. Screening and finals for A8 compare against this fresh control only.
- **Baseline-reuse guard**: fixture (`tools/eval/fixture/`) and task definitions (`tools/eval/tasks/tasks.mjs`) are unchanged in batch 2 — asserted by the untouched-file unit tests — so reusing `baseline.md` for A7-scoped/A6 is legitimate. Any future change to fixture/tasks semantics triggers a full baseline re-measure and a protocol revision note here first.
- Screen data uses the same record format and lives under the screen runId; summary lines are prefixed `SCREEN` and embedded in `summary.json` per task.
