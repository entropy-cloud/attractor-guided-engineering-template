# Mission Driver Flow Design

**Date**: 2026-06-16 (step name simplification: HEALTH_CHECK->CHECK, EXECUTE_ALL_ACTIVE_PLANS->PLANS, ROADMAP_CHECK->ROADMAP, PLAN_DRAFT->DRAFT, DEEP_AUDIT_LOOP->AUDIT)
**Scope**: `$MISSION_DRIVER_HOME/flows/mission-driver.json`, subflows `$MISSION_DRIVER_HOME/flows/plan-execution.json`, `$MISSION_DRIVER_HOME/flows/deep-audit-loop.json`
**Status**: active
**Replaces**: v3 `execute-all-active-plans` subflow + `plan-router` script
**Changes**:

- 2026-07-20 (WI4): DRAFT_PLANS exit restructured — removed the `done` exit so the AI can no longer unilaterally declare the mission complete. `onMaxRetries` changed from `{ goto: "DEEP_AUDIT" }` to `{ done: "failed" }` (retry exhaustion = failure). The `markerAliases["done"]` alias was removed. Mission completion is now decided by the engine's audit-gate when `DRAFT_PLANS` emits `nothing` and the per-run audit budget is exhausted with no active plans or open audits (see `step-execution-and-audit-count-design.md` §4.2). Section 3 mermaid + DRAFT_PLANS step description + Exit Mechanism updated.
- 2026-07-22 (mdc-1, convergence): two coupled changes to stop pure-audit-mode runs from always burning `maxAuditRounds`. (a) **Clean short-circuit** — the engine audit-gate `_shouldCompleteOnAuditQuota` now completes when `auditRound >= 1` (DEEP_AUDIT ran at least once) AND `activePlans()`/`openAudits()` are both empty, instead of requiring `auditRound >= maxAuditRounds`. `maxAuditRounds` stays as the safety **ceiling** in the `run()` entry gate. This restores the old first-round clean exit while keeping engine-enforced termination. (b) **Priority drafting gate** — audit findings are graded `[P0]`/`[P1]`/`[P2]` in the report; `draft-from-audit` drafts remediation plans only for `P0`+`P1`, moves `P2` to the follow-up backlog, and closes `P2`-only audits with `> Audit Status: triaged` (a terminal, non-open status excluded by `openAudits()`). Net effect: a run whose only findings are `P2` converges in ≤1 confirmation audit round with zero remediation plans.
- 2026-06-21: Reordered main cycle from `CHECK -> EXEC -> DRAFT -> REVIEW -> EXEC` to `CHECK -> REVIEW -> EXEC -> DRAFT -> REVIEW`. Single transition change: `CHECK.pass` now goes to `REVIEW_PLANS` instead of `EXEC_PLANS`. Rationale: on resume (restart with state on disk), the previous order ran `DRAFT_PLANS` before `REVIEW_PLANS`, which risks re-drafting plans that already exist as `draft` from a previous run. New order ensures any `draft` backlog is reviewed and promoted to `active` before `DRAFT_PLANS` is allowed to create new work. Steady-state cycle is unchanged in shape (3-step), just rotated. Empty `draftPlans()` forEach short-circuits to `all_complete` without an AI call, so the extra REVIEW on fresh start is one cheap file scan. Also brought Section 3 mermaid in line with the actual JSON transitions (REVIEW_PLANS is `type: "agent"` with `forEach: draftPlans()`, not the doc's old "group + scan-reviewed-plans script" — that broader drift is not fully cleaned up here, only the arrows relevant to this reorder).

---

## 1. Design Conclusions

1. **Stack-nested flows**: Main flow + two reusable subflows (`plan-execution`, `deep-audit-loop`), replacing v3's `execute-all-active-plans` subflow.
2. **AI fix up-front**: `CHECK` is an AI agent step that can auto-diagnose and fix build failures, with **context-free retry** (fresh session each time).
3. **EXEC_PLANS uses group + forEach**: `scan-active-plans` script scans all active plans into `items`, `EXECUTE_EACH_PLAN` uses `forEach` to run `plan-execution` subflow for each plan. No internal loop -- the main flow re-scans after returning from `DRAFT_PLANS` or `AUDIT`.
4. **Deep audit flow**: `deep-audit-loop` subflow (MULTI_AUDIT -> OPEN_AUDIT -> DRAFT_FROM_AUDITS), completes audit and plan creation within the subflow; execution is handled by the main flow's `EXEC_PLANS`.
5. **Plan Draft merges audit (v5)**: `DRAFT_PLANS` merges drafting and independent sub-agent review into a single step outputting `created` + PLAN_FILE. The review loop (max 2 rounds, independent session sub-agent) completes within the step, removing the engine-level PLAN_AUDIT step and its retry/onMaxRetries transitions.
6. **Subflow marker passthrough**: Subflows return the actual marker of their last internal step, not a hardcoded `"complete"`/`"failed"`.
7. **Fault-tolerant fallback to EXEC_PLANS**: All unexpected failures in subflows and agent steps route back to plan execution, never breaking the overall loop.
8. **No parameter passing between top-level steps**: Top-level transitions never use `append`. Each step reads its own data from `delegates.vars` (mission.json config) or from files on disk. This ensures any top-level step can be executed independently via `--step <STEP_NAME>` without needing a prior step to have run. Data sharing between steps happens through files (plan files, audit result files, roadmap), not through in-memory prompt appends.

---

## 2. Background and Motivation

Problems with the old flow:

| Problem                                                  | Impact                                                                              |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `DETECT_START` all transitions pointed to `HEALTH_CHECK` | Wasted a subprocess, result unused                                                  |
| `HEALTH_CHECK` was a tool step (only ran `mvnw`)         | Build failure could only go to `FIX_BUILD`, no self-healing                         |
| `FIX_BUILD` had no retry loop                            | One fix failure ended everything                                                    |
| No active plan detection                                 | Entire flow processed one plan at a time, no "process all active plans first" logic |
| `DEEP_AUDIT` was single-step                             | Audit -> draft -> execute -> no re-audit, couldn't ensure all issues were addressed |

v2 introduced subflows and PLAN_ROUTER, but PLAN_ROUTER's goto jumps caused ping-pong semantics: "execute one plan -> jump back to router -> jump again", which didn't match the intuitive "execute all plans first" expectation.

v3 switched to stack nesting: `EXEC_PLANS` is a self-contained step that iterates all active plans via `plan-execution` subflow, returning only when done. This is like a function call stack -- "push execution frame, pop execution frame".

---

## 3. Top-Level Flow

```mermaid
flowchart TD
    HC["CHECK<br/>AI agent"] -->|pass| RP["REVIEW_PLANS<br/>AI agent<br/>forEach: draftPlans()"]
    HC -->|fail x3| FAILED

    RP -->|all_complete / some_failed / all_failed| EAP["EXEC_PLANS<br/>subflow: plan-execution<br/>forEach: activePlans()"]

    EAP -->|all_complete / some_failed / all_failed| DP["DRAFT_PLANS<br/>AI agent"]

    DP -->|created| RP
    DP -->|nothing| DAL["DEEP_AUDIT<br/>subflow: deep-audit-loop"]
    DP -.->|nothing + audit-gate hits| DONE["completed<br/>(engine audit-gate, not AI)"]

    DAL -->|complete| DP
    DAL -->|failed| DP

    RP -.->|maxCycleVisits| DONE
```

Steady-state cycle: `REVIEW_PLANS -> EXEC_PLANS -> DRAFT_PLANS -> REVIEW_PLANS -> ...`

Entry point is now `REVIEW_PLANS` (right after `CHECK`), not `EXEC_PLANS`. This ensures that on resume (restart with `draft` plans left over from a previous run), the backlog is reviewed and promoted to `active` _before_ `DRAFT_PLANS` gets a chance to create duplicate plans for the same roadmap items. On a fresh start with empty queues, `REVIEW_PLANS` runs with `draftPlans() -> []`, the engine short-circuits the empty forEach to `all_complete` without invoking the AI, and the flow falls through to `EXEC_PLANS` -> `DRAFT_PLANS` normally.

> **WI4 — DRAFT_PLANS exit change**: the `done` exit was removed; the AI can no longer unilaterally declare the mission complete. Mission completion is decided by the engine's audit-gate: when `DRAFT_PLANS` emits `nothing` AND `auditRound >= maxAuditRounds` AND `activePlans()`/`openAudits()` are both empty, the run completes via the audit-gate (emits a `transition` event with `via: "audit_gate"`). In all other `nothing` cases the flow goes to `DEEP_AUDIT` as before. See `step-execution-and-audit-count-design.md` §4.2. _(M2-WI22 note: the engine gate is unchanged, but its `openAudits()` leg is retired — the expression key is deleted from the registry, so production runs see `[]` (no open audits) from the optional-chained consumer; the gate reduces to the `activePlans()` leg.)_

### Step Descriptions

**CHECK** (`prompts/health-check.md`)

- AI agent step, runs build command, on failure AI self-diagnoses and fixes.
- `fail` transition configured with `retry: CHECK, maxRetries: 3`, no append buffer, so each retry is **empty context + new session**.
- On continued failure, exits via `onMaxRetries`.

**EXEC_PLANS** (`type: "group"`, `maxRounds: 1`)

- Two internal steps: `SCAN_PLANS` (`scan-active-plans` script) -> `EXECUTE_EACH_PLAN` (`forEach: "items"`).
- `SCAN_PLANS` scans `plansDir`, collects all active plan paths into a JSON array in `flowVars.items`.
- No active plans -> `exit: "done"`, skips execution.
- Has active plans -> `EXECUTE_EACH_PLAN` uses `forEach` to run `plan-execution` subflow for each item.
- Each item passed via `flowArgs: { PLAN_FILE: "{{forEachItem}}" }` (template variables resolved per iteration).
- No internal loop -- main flow re-scans after returning from `DRAFT_PLANS` or `AUDIT`.
- See Section 4.

**DRAFT_PLANS** (`prompts/draft-from-roadmap.md`)

- Merges drafting and self-audit (v5): agent writes the plan, then switches to coordinator mode, spawns independent sub-agent for adversarial review (max 2 rounds), outputs `created` after passing (zero Blocker/Major).
- Review loop completes within a single step, no engine-level PLAN_AUDIT step.
- On failure to pass: degraded mode, still outputs `created`, plan proceeds to execution, downstream closure/deep audit provides fallback.
- Independence guarantee: review sub-agent is an independent session (different task_id), cannot see coordinator context.
- **Exits (post-WI4, mdc-1; openAudits leg retired M2-WI22 — the registry key is gone, production `openAudits()` reads as `[]`)**: `created` → REVIEW_PLANS; `nothing` → DEEP_AUDIT, OR audit-gate short-circuit to `completed` when `auditRound >= 1 && openAudits().length === 0 && activePlans().length === 0` (mdc-1 clean short-circuit — engine decision, not AI; `maxAuditRounds` remains the safety ceiling in the `run()` entry gate). The legacy `done` exit was removed in WI4 — the AI can no longer unilaterally declare the mission complete. `onMaxRetries` was changed to `done: "failed"` (retry exhaustion = failure, not escape into audit).

**REVIEW_PLANS** (`type: "group"`, `maxRounds: 1`)

- Pure mechanical step: `scan-reviewed-plans` script finds `reviewed` plans -> `PROMOTE_EACH_PLAN` promotes each to `active` via `plan-promote` subflow.
- Zero AI calls.

**AUDIT** (subflow `deep-audit-loop.json`)

- See Section 6.

**Exit Mechanism**

- `EXEC_PLANS` `done` -> `DRAFT_PLANS` `nothing` -> `AUDIT` -> `DRAFT_PLANS` -> ...
- WI4 (post-change) + mdc-1 (openAudits leg retired M2-WI22): when `DRAFT_PLANS` emits `nothing` and `auditRound >= 1 && openAudits().length === 0 && activePlans().length === 0`, the engine's audit-gate short-circuits the run to `completed` without entering another DEEP_AUDIT round (mdc-1 clean short-circuit; `auditRound >= maxAuditRounds` still fires independently in the `run()` entry gate as the safety ceiling).
- Engine's `maxCycleVisits` (default 30) or `maxTotalSteps` (default 500) triggers natural termination.
- When all active plans executed, no roadmap backlog, no new audit findings, the loop idles until `maxCycleVisits`.
- `EXEC_PLANS` is a group (`maxRounds: 1`), no internal loop -- re-scanning relies on main flow returning from `DRAFT_PLANS`/`AUDIT`.

---

## 4. SCAN_PLANS + forEach Pattern

`EXEC_PLANS` is a `type: "group"` step (`maxRounds: 1`) with two internal sub-steps:

### SCAN_PLANS (`scan-active-plans` script)

```javascript
function scanActivePlans(delegates, flowVars) {
  // Scan all non-00- prefixed .md files in plansDir
  // Extract Plan Status, collect all active/planned/in-progress plans
  // Write JSON array ['path1.md', 'path2.md', ...] to flowVars.items
  // Return "ok" (has active plans) or "empty" (none)
}
```

### EXECUTE_EACH_PLAN (forEach subflow)

```json
{
  "type": "subflow",
  "flow": "plan-execution",
  "forEach": "items",
  "flowArgs": { "PLAN_FILE": "{{forEachItem}}" }
}
```

### Flow

1. `SCAN_PLANS` scans and sets `flowVars.items` -> returns `ok` (has plans) or `empty` (none).
2. `ok` -> `EXECUTE_EACH_PLAN` iterates `items`, calling `plan-execution` subflow per item.
3. `forEachItem` mapped to `PLAN_FILE` via `flowArgs` (engine resolves template variables per iteration).
4. `EXECUTE_EACH_PLAN` returns `all_complete`/`some_failed`/`all_failed` -> group exits `done`.
5. `empty` -> group exits `done` directly.

---

## 5. plan-execution Subflow

> **CLOSURE consolidated (2026-09-07, user-initiated from a nop-app-iot iot-platform run observation; full rationale in §11)**: BUILD_VERIFY is dissolved into CLOSURE_AUDIT — one independent closer visit now runs the verification suite, records `## Verification` pass lines, performs the semantic audit, writes the `## Closure` receipt, and applies the commit strategy. CLOSURE_SCRIPT_CHECK routes **both** `pass` and `fail` to CLOSURE_AUDIT: the closer visit is mandatory on every run (under the merged duties it is never redundant), replacing the old "pass skips the audit" shortcut. Prior state (until 2026-09-06): `pass → BUILD_VERIFY` skipped the audit; CLOSURE_AUDIT `approved` went back to BUILD_VERIFY; BUILD_VERIFY was the suite runner + committer + Verification writer.

```mermaid
flowchart TD
    EX["EXECUTE<br/>AI agent"] -->|pass| CSC["CLOSURE_SCRIPT_CHECK<br/>script"]
    EX -->|fail x3| CSC

    CSC -->|pass| CA["CLOSURE_AUDIT<br/>AI agent — single independent closer"]
    CSC -->|fail| CA

    CA -->|approved| DONE["done: completed"]
    CA -->|fixed| CSC
    CA -->|issues x3| EX
    CA -->|fail x3| EX
```

### Step Descriptions

**EXECUTE** (`prompts/execute.md`)

- AI executes each Phase of the plan file (from the first `- [ ]` to all `[x]`).
- Runs tests after each Phase to confirm.
- Updates roadmap item status; does NOT write closure receipts or `completed` (completion is derived, 01 §5.2).
- Returns `success` (alias -> `pass`) or `failed`.

**CLOSURE_SCRIPT_CHECK** (`closureScriptCheck` script function)

- Calls `plan-check.mjs`'s `inspectPlan()` to check:
  - All checklist items are checked `[x]`
  - The 01 §5.2 completion formula (receipt-aware, M2-WI41)
- Both outcomes route to CLOSURE_AUDIT: `fail` carries the derivation reasons into the closer; `pass` (formula already satisfied, e.g. on resume) still gets the mandatory independent closer visit, which takes the light path (suite + semantics + commits; receipts already in place).

**CLOSURE_AUDIT** (`prompts/closure-audit.md`) — the single independent closer

- Runs the real verification suite (mission typecheck/build/lint/test, sequential; incremental-Maven scoping), fixes failures itself (bounded), re-runs until green.
- Performs the semantic closure audit (Exit Criteria vs live repo, anti-hollow, deferred honesty, docs sync).
- Records `## Verification` pass lines (only for keys that ran green in this visit) and the `## Closure` dispatch/accepted receipt — verify-then-record, never receipts for unrun commands.
- Applies the commit strategy last (detects EXECUTE's commit mode; code/doc split), so the doc commit includes the receipts it just wrote.
- Returns `approved` (full closure in this visit, `plan-check.mjs --strict` self-verified green) → done; `fixed` (edited but closure incomplete) → CLOSURE_SCRIPT_CHECK re-check; `issues` (genuinely unfinished) / `fail` (step-level error) → retry EXECUTE.

### Retry Strategy

| Step                       | On Failure    | Max Retries                                |
| -------------------------- | ------------- | ------------------------------------------ |
| EXECUTE                    | retry EXECUTE | 3                                          |
| CLOSURE_AUDIT issues/fail  | retry EXECUTE | 3 (with audit feedback appended on issues) |
| CLOSURE_AUDIT onMaxRetries | done: failed  | --                                         |

---

## 6. deep-audit-loop Subflow

> **RETIRED open-audit channel + topology simplification (2026-08-26, age-autonomy M2-WI22, plan `docs/plans/age-autonomy/2026-08-25-0950-2`)**: the legacy external-audit channel is retired — `flow-loader.js` no longer exports an `openAudits()` expression (the `> Audit Status:` header scan and its mission-level classifier are deleted; open audit state lives in the roadmap `## Deep Audit Record` dispatch/accepted pairing, M1-WI8). The subflow dropped the two scan/draft step nodes (`CHECK_OPEN_AUDITS`, `SCAN_NEW_RESULTS`; the shared `DRAFT_FROM_AUDITS` prompt `prompts/draft-from-audit.md` was deleted with them). `entry` now goes straight to `MULTI_AUDIT`; `OPEN_AUDIT` terminates directly (`otherwise`/`transitions`/`onError` all → `done: completed`). Equivalence pinned on the engine `when` semantics (a missing `when` means the condition blocks are skipped and the step EXECUTES): with zero open records the deleted nodes' `otherwise` arms took exactly those paths. The historical description below is retained as the pre-WI22 record.

```mermaid
flowchart TD
    MA["MULTI_AUDIT<br/>when: multiAuditPrompt"] -->|clean/issues| OA
    MA -->|when false / onError| OA

    OA["OPEN_AUDIT<br/>when: openAuditPrompt"] -->|clean/issues| DONE
    OA -->|when false / onError| DONE
```

### Flow Logic (post-WI22: Linear, No Loop)

1. **MULTI_AUDIT** (when `multiAuditPrompt` is non-empty): Multi-dimensional audit, writes result file. **No data dependency** with OPEN_AUDIT; clean/issues both proceed to next step.
2. **OPEN_AUDIT** (when `openAuditPrompt` is non-empty): Open-ended audit, writes result file. Independent from MULTI_AUDIT. All three exit faces (clean/issues via transitions, when-false via otherwise, onError) terminate `done: completed`.

### Design Rationale

- **MULTI_AUDIT / OPEN_AUDIT fully independent**: Sequential execution, no append handoff, no marker-driven branching. Each independently configured (`prompts.multiAudit` / `prompts.openAudit`); skipped if empty.
- **Linear, no loop**: A fixed two-step pass (post-WI22; pre-WI22 it was two scan points + a drafting node), no infinite loop risk.
- Historical (pre-WI22) rationale — scan-driven drafting, the mdc-1 P0/P1/P2 priority gate, `Audit Status: triaged` closure — retired with the channel: audit findings now land in plans/roadmap directly, and no expression function reads `> Audit Status:` lines.

---

## 7. Subflow Marker Propagation Rules

Subflow steps (`type: "subflow"`) use **transparent passthrough** -- the subflow returns the actual marker of its last internal step.

### Impact on Flow

| Step Type                   | Returned Marker                                                   | Consumer                      |
| --------------------------- | ----------------------------------------------------------------- | ----------------------------- |
| `EXEC_PLANS` (group)        | `"done"` (SCAN_PLANS finds no active plans or execution complete) | Main flow -> `REVIEW_PLANS`   |
| `plan-execution` (subflow)  | `"pass"` (BUILD_VERIFY passed)                                    | `EXECUTE_EACH_PLAN` (forEach) |
| `plan-execution` (subflow)  | `"failed"` (BUILD_VERIFY or EXECUTE exceeded limit)               | `EXECUTE_EACH_PLAN` (forEach) |
| `deep-audit-loop` (subflow) | `"completed"` (subflow finished)                                  | `AUDIT` step in main flow     |

---

## 8. Fault Tolerance Design

### Recovery Chain for Unexpected AI Markers

| Layer                           | Mechanism                                                                                      | Effect                                                                                         |
| ------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| **markerAliases**               | `none->created`, `revised->created` alias mapping                                              | Old markers or common variants auto-normalized                                                 |
| **Correction retry**            | `onUnknownMaxRetries: 2`, system prompt asks AI for valid value                                | Novel marker values corrected via retry                                                        |
| **Subflow failure propagation** | Subflow internal `no_transition` -> subflow `failed` -> parent transition `failed->EXEC_PLANS` | Unexpected output from any subflow step doesn't deadlock; parent routes to plan execution loop |
| **onError fallback**            | For killed agent/subprocess (`ok:false`), routes to `EXEC_PLANS`                               | Process-level failures also recoverable                                                        |

### Subflow Failure Propagation Example

```
DRAFT (inside deep-audit-loop subflow)
  -> AI outputs "none" (removed old marker)
  -> markerAliases: none -> created (if no alias)
  -> correction retry fails 2x -> no_transition
  -> deep-audit-loop subflow returns status="no_transition"
  -> parent step AUDIT: marker="failed"
  -> transition: failed -> EXEC_PLANS
  -> flow continues (no active plan, back to DRAFT_PLANS)
```

### Subflow Notes

- `EXEC_PLANS` is `type: "group"` (inline steps, no isolated flowVars); `EXECUTE_EACH_PLAN` is `type: "subflow"`.
- Group sub-steps share main flow's `flowVars`; subflow `flowVars` are isolated from parent (passed via `flowArgs`/`delegates.vars`).
- `{{forEachItem}}` template variable in `flowArgs` is resolved per forEach iteration (v4 engine fix).
- Any step's `onError`/`onUnknown` failure inside a subflow/group does not directly terminate the parent flow.

---

## 9. Rejected Alternatives

| Alternative                                            | Rejection Reason                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HEALTH_CHECK` stays as tool step                      | AI has diagnosis and fix capability; tool step only runs build command, cannot auto-fix                                                                                                                                                                                                                    |
| `DEEP_AUDIT` linear in main flow                       | Cannot form audit-execute-re-audit closed loop                                                                                                                                                                                                                                                             |
| `execute-all-active-plans` subflow keeps internal loop | PLAN_ROUTER <-> EXECUTE_PLAN jumping violates stack-nesting semantics; group + forEach executes all active plans in one pass, external loop (DRAFT_PLANS/AUDIT) handles re-scanning                                                                                                                        |
| v2 `PLAN_ROUTER` goto jumps                            | PLAN_ROUTER mixed scanning + routing responsibilities; goto semantics caused "execute one plan -> jump to router -> jump again" ping-pong                                                                                                                                                                  |
| `plan-router` script keeps single-plan scan            | Replaced with `scan-active-plans` that scans all active plans into `items`, paired with `forEach` to execute multiple in one pass                                                                                                                                                                          |
| PLAN_DRAFT keeps `none`/`revised` branches             | AI frequently picked wrong branch, plans got skipped; single `created` output forces plan creation always                                                                                                                                                                                                  |
| Inline `plan-execution` logic into main flow           | Used in two places (EXEC_PLANS + deep-audit-loop), extracted as subflow to avoid duplication                                                                                                                                                                                                               |
| PLAN_AUDIT as independent engine step (v4 and earlier) | In continuous auto-loop, review only follows draft; independent orchestration step adds round-trip overhead without information gain; review independence comes from independent session sub-agent (not independent orchestration step); merged degraded fallback handled by downstream closure/deep audit |

---

## 10. Relationship to Existing Design

- This design depends on `flow-engine-design.md`'s Step/Transition/Subflow/Group/forEach mechanism.
- Flow definitions at `flows/mission-driver.json`, subflows at `flows/plan-execution.json`, `flows/deep-audit-loop.json`.
- Script functions `scanActivePlans`, `closureScriptCheck` in `src/flow-loader.js`.
- `flowArgs` template variables resolved per forEach iteration in `src/engine.js`.

---

## 11. Closure Gate Consolidation — CLOSURE_AUDIT absorbs BUILD_VERIFY (2026-09-07)

**Motivation** (user-initiated, from a nop-app-iot iot-platform plan-execution run): every plan closure paid 3 agent visits (EXECUTE → CLOSURE_SCRIPT_CHECK fail → CLOSURE_AUDIT → CLOSURE_SCRIPT_CHECK → BUILD_VERIFY) and ran the verification suite twice (once in CLOSURE_AUDIT semantic verification, once again in BUILD_VERIFY). The FAIL-then-audit routing itself is by design and stays: the 01 §5.2 completion formula requires receipts only the independent auditor may write, so the first script check after EXECUTE must fail into CLOSURE_AUDIT (M2-WI41). The third visit was the removable cost.

**Decision**: BUILD_VERIFY is dissolved into CLOSURE_AUDIT as the **single independent closer**, with in-visit ordering verify-then-record:

1. run the real verification suite (mission `typecheck/build/lint/test`, sequential; incremental-Maven `-pl <module> -am` scoping), fix failures itself (bounded), re-run until green;
2. perform the semantic closure audit (former PASS-path checks 0-5);
3. record `## Verification` pass lines (only for keys that actually ran green in this visit) and the `## Closure` dispatch/accepted receipt;
4. apply the commit strategy **last**, so the doc commit includes the receipts written in step 3.

**Why independence is preserved**: the independence boundary is EXECUTE vs every downstream role — an executor must never self-close. The auditor and the verifier were both downstream; merging them keeps exactly one independent closer. The "mechanical gate must re-verify auditor edits" concern (the reason the 2026-09-06 `fixed` short-circuit routed through CLOSURE_SCRIPT_CHECK) is covered differently: before returning `approved` the closer itself runs `node plan-check.mjs <plan> --strict` — the same deterministic tool the script gate runs — so a second script visit adds no information on the full-closure path. The `fixed → CLOSURE_SCRIPT_CHECK` route is retained as the fallback for visits that edit the plan but cannot complete full closure.

**Topology change**: CLOSURE_SCRIPT_CHECK `pass` now also routes to CLOSURE_AUDIT (previously `pass → BUILD_VERIFY` skipped the audit on the "audit is redundant on pass" rationale — void under the merged duties, since the closer visit now carries the suite + commit work and is never redundant). This also guarantees the mandatory independent closer visit on resumed runs whose formula is already satisfied.

**Invariants unchanged**: the completion formula and its writer-agnostic evidence; EXECUTE forbidden from writing receipts or `completed`; `closureScriptCheck` logic (M2-WI41) untouched; retry budgets unchanged (3 per step).

**Edge constraint**: plans should declare `verify` keys explicitly in frontmatter; when absent, the closer derives the mission default (`verify: [test]`, 01 §4.1) and records pass lines only for keys it actually ran green.

**Supersedes**: §5 pre-2026-09-07 topology; the writer split wording ("BUILD_VERIFY records Verification / CLOSURE_AUDIT records Closure") in consumer-repo plan guides (nop-app-iot guide rule 11 updated in step). `runner.js` keeps the `BUILD_VERIFY` prompt-map entry for custom flows; `prompts/build-verify.md` is retained but unreferenced by stock flows.

**Rejected alternatives**:

| Alternative                                                                      | Rejection Reason                                                                                                                                                                                 |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Let EXECUTE run the closure audit itself                                         | Destroys the independence law (self-closing must stay structurally impossible); loses the issues→EXECUTE enforcement loop; executor-asserted completion is exactly what the gate exists to check |
| Reorder to BUILD_VERIFY before CLOSURE_AUDIT (keep both steps)                   | Keeps 3 visits and the duplicate suite run; the audit would still need to re-run the suite to trust it, so no cost is removed                                                                    |
| CLOSURE_SCRIPT_CHECK `pass` → done directly (skip closer when formula satisfied) | The suite/commit duties would have no owner on the resume path; the mandatory closer visit is cheap insurance and keeps one uniform post-EXECUTE shape                                           |
