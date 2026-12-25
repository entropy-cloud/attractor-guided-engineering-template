# Tools Workspace

`tools/` is a pnpm workspace for repository-local engineering utilities and the mission-driver engine.

The template root is intentionally not a Node.js project. This keeps the copied template usable for non-Node repositories while still allowing optional Node-based tooling.

The scripts in this directory inspect the parent repository.

## Workspace Layout

`tools/` is the pnpm workspace root (see `pnpm-workspace.yaml`). Members:

| Member                       | Path                        | Purpose                                                              |
| ---------------------------- | --------------------------- | -------------------------------------------------------------------- |
| `age-template-tools` (root)  | `tools/`                    | Shared devDeps (`jscpd`, `prettier`) + repo-level check/lint scripts |
| `mission-driver`             | `$MISSION_DRIVER_HOME/`     | The AGE dev-loop engine (zero npm deps; `commander` vendored)        |
| `mission-driver-monitor-web` | `$MISSION_DRIVER_HOME/web/` | Vue 3 monitor dashboard frontend                                     |

Single lockfile (`tools/pnpm-lock.yaml`); single `packageManager` pin (`pnpm@10.27.0`, inherited by members). The engine member stays zero-dep — workspace membership does not inject dependencies.

## Install

Run from `tools/` (installs all workspace members):

```bash
pnpm install
```

## Tool Selection Rule

Files kept in this directory should satisfy at least one of these conditions:

- generic enough to be useful across many copied projects
- representative enough to serve as a reusable example pattern

Do not keep one-off migration scripts, repo-specific cleanup scripts, or tools that mainly encode a single team's naming policy.

## Core Tools

- `check-doc-references.mjs`: validate backtick paths and markdown links referenced in active docs
- `check-oversized-code-files.mjs`: flag tracked code files that exceed line thresholds
- `check-docs-garbled.mjs`: heuristic diagnostic with `_tmp/` reports; `--blocking` fails likely-garbled candidates
- `check-install-age.sh`: closure-gate test for `install-age.sh` — runs the installer into a throwaway target and verifies scaffold correctness (used by the template-realproject-split plan + onboarding-mission plan)
- `install-age.mjs`: cross-platform manifest installer; shell/Windows launchers delegate to it. Consumer contract tests: `node --test tools/install-age.test.mjs tools/install-age.integration.test.mjs` from the repository root.
- `migrate-guides-layout.mjs`: generic one-time layout migration for projects still on the all-in-one `guides/` directory — moves AGE workflow/record guides to `docs/age-guides/` and listed project technical standards (default `coding-conventions.md`) to `docs/architecture/`, rewrites path/Markdown references, removes the old directory. Dry-run by default (`--apply` to write; `--root <project>`; `--to-architecture <csv>`; `--check`); tests in `migrate-guides-layout.test.mjs`. Kept while older consumer copies still need the layout migration.
- `age-drift.mjs`: installed standalone, read-only origin inspection; run `node tools/age-drift.mjs [target]`. Exit 0 unchanged, 1 drift, 2 unknown/invalid origin or inspection error. No overwrite, upgrade, remote fetch or secret configuration storage. See `docs/architecture/template-vs-realproject-boundary.md` for installation safety and limits.

These are lightweight, generic, and reasonable to keep enabled by default.

Source packaging gate: `node tools/verify-consumer.mjs` (or `pnpm --prefix tools check:consumer`). Fixed suites cover installation, workflow delivery, guard negative controls, installed guide/hook smoke and CI triggers. This checks managed consumers, not all legacy source-doc references; run the reference checker separately for that broader diagnostic. The aggregate, tests and source CI are not installed downstream.

## Example Tools

- `check-duplicates.mjs`: wrap `jscpd` for copy-paste detection
- `code-stats.mjs`: print code and docs statistics
- `audit/`: example rule-based audit scanner plus starter rules

These are kept as representative examples of reusable tooling patterns, not as mandatory policy for every copied project.

## Common Commands

Run from `tools/`:

```bash
pnpm check                # repo-level doc/code checks
pnpm stats                # code and docs statistics
pnpm check:duplicates     # copy-paste detection via jscpd
pnpm audit:suspects       # rule-based audit scanner
pnpm md:test              # mission-driver engine tests (node --test + prompt-check)
pnpm md:web:build         # rebuild monitor frontend dist
pnpm md:web:check:dist    # verify committed dist is fresh (CI guard, local mirror)
```

## Mission Driver

`$MISSION_DRIVER_HOME/` is a **mission-driven development loop engine** — a generic opencode-based workflow that cycles through health-check → execute plans → draft plans → review plans → deep audit.

It is developed and used in this repository only. It is NOT part of the consumer distribution (retired from `install-age.manifest`): consumers get the standalone `tools/` helper chain, and engine upgrades are explicit, reviewed integrations in this repo, never inherited from a shared checkout.

### Consumer Distribution Boundary

Consumers never receive the engine: `install-age.manifest` carries no mission-driver entries, and `--with-mission-driver` is no longer a valid installer flag. Consumers coordinate roadmaps and plans with the standalone helpers (`plan-status.mjs`, `commit-plan.mjs`, doc guards) per `docs/age-guides/roadmap-goal-execution.md`.

### Per-Project Setup

1. `tools/mission-driver.sh` — the installed launcher
2. `missions/<name>.json` — mission config with project paths and commands

Run `draft <description>` to have the AI generate a mission.json:

```bash
./tools/mission-driver.sh draft "Build the component library"
```

See `mission.json.example` and `design/mission-design.md` for the full schema.

## Configuration

- `check-doc-references.mjs`
  Uses `AGE_REPO_ROOT`, `AGE_ACTIVE_DOC_ROOTS`, and `AGE_ACTIVE_DOC_FILES` for explicit scoped scans. Reference classification conventions live in `docs/age-guides/doc-organization.md`; there is no whole-file ignore list.
- `check-oversized-code-files.mjs`
  Uses `AGE_OVERSIZED_WARN_LINES`, `AGE_OVERSIZED_ERROR_LINES`, and `AGE_CODE_ROOT_PREFIXES`.
- `check-duplicates.mjs`
  Uses `AGE_DUPLICATE_SCAN_ROOTS`.
- `audit/`
  Uses `AGE_AUDIT_ROOTS`.

## Plan / Roadmap State Tools

- `plan-status.mjs` — plan frontmatter status transitions (transition law enforced: `completed` derived-never-written, `held` requires a hold reason, terminal states never revive), whole-repo plan inventory (`--list`), and roadmap completion verdict by checkbox count (`--roadmap`). See `docs/age-guides/plan-authoring-and-execution.md`.

## Vendored Libraries

- `vendor/js-yaml.mjs` — js-yaml 4.1.1 (MIT), single-file ESM copy. The reusable YAML parser for all tools in this directory; do not add npm dependencies for YAML — import this file.
