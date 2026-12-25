# <project-name> Onboarding Roadmap

> Drive the AI to read this project's codebase and fill in the copied AGE template docs based on actual tech stack, entry points, and verification commands. Run after `./install-age.sh` to personalize the workspace. Format rules: `docs/age-guides/roadmap-authoring.md`.

## Work Item Status

### M1 — Onboarding

- [ ] WI1 Project scan — produce `docs/input/project-scan.md` (stack / entry points / verification commands). If the repository has no build skeleton yet, the deliverable is instead an initialisation proposal (toolchain choice + first green smoke test) per `START-HERE-after-copy.md` step 0 (Deliverable: `docs/input/project-scan.md`)
- [ ] WI2 Fill docs/context/project-context.md (every verification command must be real — no placeholders) (Owner: `docs/context/project-context.md`; deps: WI1)
- [ ] WI3 Fill docs/context/ai-autonomy-policy.md (Owner: `docs/context/ai-autonomy-policy.md`; deps: WI1)
- [ ] WI4 Fill docs/context/codebase-map.md (Owner: `docs/context/codebase-map.md`; deps: WI1)
- [ ] WI5 Fill docs/index.md and verify every project-name placeholder is replaced (Owner: `docs/index.md`; deps: WI2)
- [ ] WI6 Fill the four architecture docs: README / module-boundaries / project-vision / system-baseline (Owner: `docs/architecture/`; deps: WI1, WI2)
- [ ] WI7 Fill docs/age-guides/application-development-workflow.md and docs/roadmaps/README.md (Owner: `docs/age-guides/application-development-workflow.md`; deps: WI2)
- [ ] WI8 Record the first green verification baseline in the log and verify docs/logs/{year}/ exists (Owner: `docs/age-guides/log-writing.md`; deps: WI2; reuse: run verification)

## Current Baseline

- scaffold copied, `<project-name>` substituted by the installer
- context/architecture files are skeletons awaiting onboarding content

## Framework / Platform Reuse

- the AGE scaffold itself: guides, skills shelves, hygiene tools, pre-commit hook — do not rebuild equivalents
- `node tools/plan-status.mjs` for plan/roadmap structural checks

## Rules

- one work item = one plan under `docs/plans/onboarding/`
- WI1 creates `docs/input/` with its first real content (the project scan) — on-demand directory rule per `docs/age-guides/doc-organization.md`
- tick a checkbox only after the delivering plan's closure audit passes
