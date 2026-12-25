# AGENTS.md

## Project Intent

`mission-driver (self-hosting AGE workspace)` uses a lightweight Attractor-Guided Engineering workflow: the repo is the source of truth, chat is a temporary working surface, and every non-trivial change flows through owner docs → roadmap → plan → independent execution → independent audit.

Dual-audience repo: a real project (the mission-driver engine's home, developed with its own workflow) and the source of the AGE template. The engine is NOT part of the consumer distribution — consumers install only the standalone `tools/` helper chain (`docs/age-guides/roadmap-goal-execution.md`).

## Documentation Map

| Path | Owns |
| --- | --- |
| `docs/index.md` | top-level docs router |
| `docs/context/` | `project-context.md` identity, stack, real verification commands · `codebase-map.md` entry points, change routing, fragile files · `ai-autonomy-policy.md` autonomy levels, protected areas |
| `docs/age-guides/` | AGE workflow and record-format guides (normative method, current-tense, project-independent) |
| `docs/roadmaps/` + `docs/plans/<roadmap-slug>/` | milestones + work-item checkboxes · execution plans isolated per roadmap |
| `docs/requirements/` · `docs/design/` · `docs/architecture/` | implementation-ready requirement synthesis · owner docs: app-layer behavior baseline · technical structure baseline + cross-cutting technical standards (coding / language / package naming) |
| `docs/audits/` · `docs/analysis/` · `docs/lessons/` · `docs/bugs/` · `docs/logs/{year}/` | stored audit records (non-trivial only) · investigations, tradeoffs, rejected directions · numbered durable lessons · regression and root-cause notes · append-only daily dev log |
| `docs/handbook/` · `docs/references/` · `guide/` | project-authored internal engineering handbook/runbooks/walkthroughs/tutorials · external collected reference material · consumer-facing product guides (`guide/dev-guide|user-guide|impl-guide`, on-demand for consumed/implemented repos) |
| `docs/skills/{common,frontend,java}/` · `.agents/skills/` | reusable method/audit prompts · operational skills (nop-git, nop-grillme) |
| on-demand: `discussions/ input/ testing/ references/ retrospectives/ examples/ archive/` | created only when first real content exists (`docs/age-guides/doc-organization.md`) |

## Task Routing

Classify the task before acting; then read the matching guide/owner doc first:

| You are about to... | Read first |
| --- | --- |
| place or name any document | `docs/age-guides/doc-organization.md` |
| plan or choose the next work | `docs/age-guides/roadmap-authoring.md` + the roadmap |
| coordinate roadmap/goal execution / accepted-plan delivery | `docs/age-guides/roadmap-goal-execution.md` |
| run roadmap execution in explicit fast/parallel mode | `docs/age-guides/parallel-roadmap-execution.md` + `docs/age-guides/roadmap-goal-execution.md` |
| start a dev server / run e2e in a worktree | `docs/age-guides/parallel-roadmap-execution.md` § Per-Worktree Dev-Server Port + `tools/dev-port.mjs` |
| write/execute/review/close a plan | `docs/age-guides/plan-authoring-and-execution.md` |
| run any audit or review | `docs/age-guides/audit-execution.md` + `docs/skills/README.md` |
| record or triage an unresolved issue | `docs/age-guides/issue-writing.md` |
| hand off a non-trivial change | `docs/age-guides/change-handoff-checklist.md` |
| clarify a fuzzy requirement | `.agents/skills/nop-grillme/SKILL.md` |
| commit, rebase, search history, cross-repo fixes (upstream/downstream) | `.agents/skills/nop-git/SKILL.md` |
| process raw input into requirement candidates · synthesize requirements | `docs/age-guides/input-processing.md` · `docs/age-guides/requirements-synthesis.md` |
| fix a non-obvious bug | `docs/age-guides/bug-fix-writing.md` |
| distill a repeated failure into a durable lesson | `docs/age-guides/lesson-writing.md` (numbered note in `docs/lessons/`) - also evaluated by the plan-closure lesson-capture step and the change-handoff checklist |
| write a dated record: log · manual/exploratory testing · discussion | `docs/age-guides/log-writing.md` · `docs/age-guides/testing-writing.md` · `docs/age-guides/discussion-writing.md` |
| check which docs to update after a change | `docs/age-guides/doc-maintenance-checklist.md` |
| look up coding conventions · follow the default workflow | `docs/architecture/coding-conventions.md` · `docs/age-guides/application-development-workflow.md` |
| run the engine (template repo only, not shipped to consumers) | `tools/mission-driver/CONTEXT.md` |

## Hard Rules

1. **File-in, file-out.** Important inputs and outputs live in files, never only in chat.
2. **Route before code.** No jump from feature request to code while scope is unclear; ambiguity first becomes a requirement/discussion file.
3. **Plan when the triggers apply** (contract/data/auth/integration/deployment surfaces, multi-module, multi-session, >5 files, ~200+ lines, staged risk). Plans run 2–6 phases, one result surface; a work item is never spread across multiple plans — split the work item instead.
4. **Independence.** A plan is independently reviewed, executed by an independent subagent, and closure-audited by a different auditor (also distinct from the draft reviewer). Record actual actors in the plan; `node tools/plan-status.mjs --check <plan>` checks receipt pairing/declared independence, not identity authentication. Accepted-plan delivery follows the workflow guide.
5. **Normative docs stay current-tense.** No changelogs, dated sections, or history narration in architecture/design/context/requirements/age-guides/skills — history goes to `docs/logs/` (enforced by `tools/check-doc-timeliness.mjs`).
6. **One fact, one surface.** Work-item status lives only in roadmap checkboxes; plan status only in plan frontmatter; no parallel status ledgers.
7. **Log after significant changes**, and update the owning doc in the same change — or record why no update was needed. File = `docs/logs/{year}/{month}-{day}.md` for mainline work; work delivered under a roadmap in its own worktree or branch writes `docs/logs/{year}/{month}-{day}-{roadmap-slug}.md` instead (parallel-worktree rule, `docs/age-guides/log-writing.md`). Reverse chronological, append-only.
8. **Verification is real.** Commands come from `docs/context/project-context.md`; nothing is reported green that was not run; scoped passes are labeled as scoped; placeholders must be filled before any success claim. **A narrow filter is never a close gate** — `-Dtest=A,B` proves only the named classes; if the change touches a shared entry point (parser, dispatch table, catalog, exit-code path), the gate is the module suite. Check three things before believing any result: `0 tests selected` is a **failure**; a cached hit proves nothing new ran; an incremental build directory can fake **both** red (stale class — when the assertion contradicts the source, compare mtimes and decompile) and green. When a red is not yours, prove it by reproducing on a pristine checkout of the parent commit and record that evidence.
9. **Lessons and bug notes are written when they happen, not at the end.** A repeated error pattern goes lesson (`docs/lessons/NN-*.md`, indexed in its README) → reusable prompt (`docs/skills/`) → check script when it keeps recurring; write the lesson the **second** time you diagnose the pattern. A fixed non-obvious regression gets its note in `docs/bugs/` **in the same commit as the fix**; a found-but-unfixed issue gets an issue record in `docs/issues/` (`docs/age-guides/issue-writing.md`) at discovery when no roadmap work item or fixing plan already carries it. Saying "this is worth recording" in chat is not recording — if the sentence is worth saying, write the file in the same turn. New lesson numbers must be unused (max existing + 1); `tools/check-lessons-and-bugs.py` enforces index/number/header registration incrementally (new files only, so pre-existing debt does not start red).
10. **Archive is a human decision.** AI never moves files into `docs/archive/`; when a referenced file is missing, check the archive before concluding it does not exist.
11. **Task-document tools.** Read/edit roadmap and plan content through built-in Read/Edit/Write-class tools and their conflict feedback; the workflow guide owns the completion/next-selection procedure.

## Read This First

1. `docs/context/project-context.md`
2. `docs/context/ai-autonomy-policy.md`
3. the active requirement / owner doc and the guide for the task, routed via `docs/index.md` and the table above

## Verification Baseline

Do not assume example commands are valid. Use the real commands in `docs/context/project-context.md`; if blank or placeholder, stop and fill them before reporting any verification result.
