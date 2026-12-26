# mission-driver AGE Workspace Docs Index

## Purpose

This `docs/` tree is the durable memory and routing surface for `mission-driver` (the in-tree AGE loop engine this repo develops).

- start here before making workflow, requirement, design, or implementation changes
- prefer the smallest file that answers the current question
- keep durable conclusions in files, not only in chat

AGE version: **0.2** (root `AGE_VERSION` = `0.2.0`; consumers record `ageVersion` in `.age-origin.json`, inspect with `node tools/age-drift.mjs`).

## Routing Authority

- `docs/index.md` (this file) owns navigation and directory responsibilities
- `AGENTS.md` owns agent workflow rules and task routing
- `docs/design/` and `docs/architecture/` own the stable project attractor

## Read This First

| If you need to... | Read |
| --- | --- |
| Understand mandatory AI context | `docs/context/README.md` → `project-context.md`, `ai-autonomy-policy.md`, `codebase-map.md` |
| Record a requirement clarification discussion | `docs/age-guides/discussion-writing.md` |
| Distill a durable lesson | `docs/age-guides/lesson-writing.md` |
| Process raw external input | `docs/age-guides/input-processing.md` |
| Record manual/exploratory testing | `docs/age-guides/testing-writing.md` |
| Look up coding conventions | `docs/architecture/coding-conventions.md` |
| Follow the default development workflow | `docs/age-guides/application-development-workflow.md` |
| Run the roadmap → goal-directed → accepted-plan delivery loop | `docs/age-guides/roadmap-goal-execution.md` |
| Run that loop in explicit fast/parallel mode | `docs/age-guides/parallel-roadmap-execution.md` |
| Know where a document belongs / how to name it | `docs/age-guides/doc-organization.md` |
| Choose the next work item | the roadmap in `docs/roadmaps/` + `docs/age-guides/roadmap-authoring.md` |
| Understand the project goal and product shape | `docs/architecture/project-vision.md` → `docs/design/app-overview.md` |
| Understand the current app-layer baseline | `docs/design/app-overview.md`, `feature-inventory.md`, `roles-and-permissions.md` |
| Understand the current technical baseline | `docs/architecture/system-baseline.md`, `module-boundaries.md` |
| Understand the in-tree engine (mission-driver) | `tools/mission-driver/CONTEXT.md`, `docs/architecture/mission-driver-baseline.md`, `DEVELOPMENT.md` |
| Understand the AGE autonomous-run architecture | `docs/design/age-autonomy/00-overview.md` → `01-file-ledger.md`, `02-rule-law.md`, `03-supervisor.md`, `04-efficiency.md`, `05-usage.md` |
| Understand why this repo has a `template/` subdirectory | `docs/architecture/template-vs-realproject-boundary.md` |
| Understand the DSH plugin form | `docs/design/dsh-plugin-integration.md`, `docs/architecture/dsh-plugin-packaging.md` |
| Develop the DSH plugin online | `docs/references/dsh-plugin-development-guide.md` |
| Route a task before coding | `AGENTS.md` Task Routing → `docs/skills/README.md` + the owner doc |
| Start or review a non-trivial implementation | `docs/age-guides/plan-authoring-and-execution.md` + the active plan |
| Review audit workflows | `docs/age-guides/audit-execution.md` + the relevant prompt in `docs/skills/common/` |
| Record or triage an unresolved issue | `docs/age-guides/issue-writing.md` |
| Introduce or extend a machine-readable registry (feature/issue/decision/anchor data) | `docs/age-guides/evidence-registries.md` |
| Pre-flight a non-trivial change hand-off | `docs/age-guides/change-handoff-checklist.md` |
| Clarify a fuzzy requirement | `.agents/skills/nop-grillme/SKILL.md` |
| Read raw external inputs (on demand) | `docs/input/` |
| Read methodology articles | `docs/articles/` |
| Review tradeoffs or open investigations | `docs/analysis/README.md` |
| Review recent implementation history | `docs/logs/index.md` |
| Look up a past subtle regression | `docs/bugs/` (guide: `docs/age-guides/bug-fix-writing.md`) |
| Record or review exploratory testing (on demand) | `docs/testing/` |
| Review durable lessons | `docs/lessons/README.md` |
| Read implementation-ready requirements | `docs/requirements/README.md` |
| Review post-delivery gap analysis (on demand) | `docs/retrospectives/` |
| Run the autonomous engine (this repo only; not shipped to consumers) | `tools/mission-driver/CONTEXT.md` |

## Recommended Default Path

1. `docs/context/`
2. `docs/roadmaps/` when choosing work
3. `docs/requirements/` → `docs/design/` / `docs/architecture/`
4. route the task and select candidate skills
5. `docs/plans/<roadmap-slug>/` when planning triggers apply
6. independent execution → independent closure audit
7. `docs/logs/`, and `docs/bugs/` when needed

## Directory Roles

Default skeleton:

- `docs/context/` - mandatory AI context and autonomy rules
- `docs/age-guides/` - AGE workflow and record-format guides (normative method; project-independent)
- `docs/roadmaps/` - roadmaps: milestone/work-item status surfaces
- `docs/plans/<roadmap>/` - execution plans with closure criteria
- `docs/requirements/` - synthesized implementation-ready requirements
- `docs/design/` - stable app-layer owner docs
- `docs/architecture/` - stable technical owner docs + cross-cutting technical standards (coding / language / package naming)
- `docs/handbook/` - project-authored internal engineering handbook/runbooks/walkthroughs/tutorials (created on demand)
- `docs/references/` - reference material collected from outside (created on demand)
- `docs/issues/` - unresolved-issue intake, one `ISS-NNNN-<slug>.md` per problem (`docs/age-guides/issue-writing.md`; created on demand)
- `docs/registries/` - manually maintained machine-readable authoritative registries with schema + validator (created on demand; pattern: `docs/age-guides/evidence-registries.md`)
- `docs/generated/` - derived read-only indexes/reports, regenerable, never hand-edited (created on demand)
- `docs/audits/` - stored audit records
- `docs/analysis/` - investigations and tradeoffs
- `docs/lessons/` - durable engineering lessons
- `docs/bugs/` - regression history and root-cause notes
- `docs/logs/` - dated implementation memory
- `docs/skills/{common,frontend,java}/` - reusable prompts and playbooks

On-demand (see `docs/age-guides/doc-organization.md`): `docs/issues/`, `docs/handbook/`, `docs/discussions/`, `docs/input/`, `docs/testing/`, `docs/references/`, `docs/registries/`, `docs/generated/`, `docs/retrospectives/`, `docs/examples/`, `docs/archive/`, `guide/`.

Repo-specific (not part of the copied skeleton): `docs/articles/`, `docs/design/age-autonomy/` (engine law).

## Core Principle

Use files for durable truth: input captures where requirements came from; requirements capture what to build; design and architecture capture what must stay true; roadmaps capture what remains; plans capture how a slice closes; audits capture how claims were challenged; logs, tests, and bug notes preserve proof and memory.

## Naming Rule

Stable owner docs keep stable names; time-sensitive records use dated names — see `docs/age-guides/doc-organization.md`.
