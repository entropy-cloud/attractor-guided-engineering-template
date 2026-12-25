# Start Here After Copy

> This project was installed with **AGE 0.2** (`AGE_VERSION` at the root; `.age-origin.json` records `ageVersion`). Run `node tools/age-drift.mjs` to inspect provenance. Upgrade an older checkout with the template's `tools/migrate-docs-v2.mjs --root <project>` (dry-run first, then `--apply`).
>
> Manual fallback for environments without Node. The primary flow is `./install-age.sh /path/to/target "Project Name"` from a clone of the template repo (add `--profile frontend|java|all` for the skills shelf).

Do this before asking AI to implement features.

## Required Before First AI Coding

0. **Bootstrap a build skeleton first — earlier than everything below.** These docs
   treat verification as real (AGENTS.md rule 8): no success may be claimed while
   `project-context.md` still holds `<fill real command>` placeholders. A brand-new
   empty project therefore cannot fill them yet, so create the minimum toolchain and
   one green smoke test first (e.g. `mvn archetype:generate` + one passing JUnit
   test, `dotnet new` + `dotnet test`, `npm init` + one passing test), then record
   those real commands in step 1. Skipping this leaves the project stuck at step 1
   with no legitimate way to report anything green.

1. **Fill `docs/context/project-context.md`** — project identity, stack, and the REAL verification commands. As long as these are placeholders, no verification claim may be made (AGENTS.md Verification Baseline).
2. **Fill `docs/context/codebase-map.md`** — entry points and change routing.
3. **Adjust `docs/context/ai-autonomy-policy.md`** — autonomy levels and protected areas for your project.
4. **Read `docs/age-guides/doc-organization.md`** — the directory map, naming rules, and the normative/timeliness separation. Everything else assumes it.
5. **Initialise git, then wire the pre-commit hook** — `git init && git add -A && git config core.hooksPath .githooks` (fail-open: no Node → skipped). The `git init`/`git add` part is not optional bookkeeping: the doc guards (`check-docs-garbled`, `code-stats`) measure git-tracked files only and exit non-zero with a setup message until the tree is tracked.
6. **Prune the skills shelves** (`docs/skills/`) to what you will actually use, and customize the remaining prompts' Project Customization Layer sections.

## Recommended Next

- Follow `docs/age-guides/roadmap-goal-execution.md` for requirement → roadmap → host/agent execution → independent acceptance → one local delivery commit per plan. It also covers research/audit work and pending edits while an agent runs.
- Write the first roadmap under `docs/roadmaps/` (guide: `docs/age-guides/roadmap-authoring.md`) and create its `docs/plans/<slug>/` directory.
- Skim `docs/age-guides/change-handoff-checklist.md` — it encodes the historical audit findings this template is designed to prevent.

## On-Demand Directories

`docs/issues/`, `docs/handbook/`, `docs/discussions/`, `docs/input/`, `docs/testing/`, `docs/references/`, `docs/registries/`, `docs/generated/`, `docs/retrospectives/`, `docs/examples/`, `docs/archive/` (and `guide/` at the repo root) are NOT created by the copy. Create them when the first real content exists (rules in `doc-organization.md`). Empty shells are the historical root of "template does not match my project".
