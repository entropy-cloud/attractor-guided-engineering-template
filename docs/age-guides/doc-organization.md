# Document Organization

This guide is the single authority for where documents live, how they are named, and how normative and timeliness content stay separated.

## The Two Categories

Every document is one of two categories. Decide with this rule of thumb:

- **Normative document** — answers *"what is the current supported baseline?"* → stable name, no date.
- **Timeliness document** — answers *"what happened in this round / on this day / in this investigation?"* → dated name.

| Category | Directories | Naming | Update style |
| --- | --- | --- | --- |
| Normative | `docs/architecture/`, `docs/design/`, `docs/context/`, `docs/requirements/` (baseline files), `docs/age-guides/`, `docs/handbook/`, `docs/skills/`, `docs/registries/`, `docs/roadmaps/`, `AGENTS.md` | stable name, no date | update in place; must match or lead the implementation |
| Timeliness | `docs/plans/`, `docs/roadmaps/` (roadmap files), `docs/audits/`, `docs/logs/`, `docs/bugs/`, `docs/issues/`, `docs/analysis/`, `docs/lessons/`, `docs/testing/`, `docs/discussions/` | dated or numbered name (see Naming Conventions) | append-oriented; never rewritten to look like history did not happen |

## AGE Guides vs Architecture Standards

Keep the normative kinds apart so placement stays predictable:

- **`docs/age-guides/`** — the AGE method itself: workflow, planning/audit procedure, and record formats (roadmap, plan, log, lesson, bug, issue, discussion). Project-independent.
- **`docs/architecture/`** — this project's technical structure and cross-cutting rules: system baseline, module boundaries, coding conventions, language/toolchain rules, package naming/publishing standards. Binding rules live here.
- **`docs/handbook/`** — this project's own internal engineering handbook: runbooks, deployment/agent walkthroughs, field guides, domain tutorials, query-routing manuals, deep-drive guides. Audience: this repo's builders and agents. Stable names, flat by default, optional topic subdirectories; stable names updated in place, not partitioned by year. Handbook pages link to binding rules and never restate them.
- **`guide/`** (top level, NOT under docs/) — consumer-facing product documentation for repos whose output is consumed or implemented by others: `dev-guide/` (extend the product), `user-guide/` (use the product, incl. tutorials), `impl-guide/` (deploy/deliver the product). **External** audience (implementers, secondary developers, end users). Audience test: after finishing the doc, who benefits — this repo's builders (→ docs/) or the product's consumers (→ guide/)?
- **`docs/references/`** — material collected from outside this project (transcriptions, corpus/vendor research, external stack guides). Provenance is external; it may lag its upstream.
- **`docs/design/`** — app-layer product behavior only.
- **`docs/context/`** — the smallest mandatory read-first orientation; never long how-to guides.
- **`docs/issues/`** — unresolved-issue intake (external trackers/monitoring/customer reports, or AI-discovered findings): one independently triageable problem per file, stable ID `ISS-NNNN-<slug>.md`, record format in `docs/age-guides/issue-writing.md`. No open/closed subdirectories, no rolling summary ledger.
- **`docs/registries/`** — manually maintained, machine-readable authoritative registry data with a schema and validator under `tools/`. Registry-specific files keep their own naming; the owning schema/validator README is registered here. Registries whose entries simultaneously carry requirement semantics (owner doc, acceptance statement, lifecycle status — e.g. feature registries) are the **requirement-carried registry** variant and live under `docs/requirements/<topic>/` instead; see `docs/age-guides/evidence-registries.md` for the full pattern (envelope, ID grammar, module-per-file scaling, code-linkage layer, derived outputs).
- **`docs/generated/`** — derived read-only indexes/reports generated from docs sources or `registries/`. Marked generated, regenerable, never hand-edited; build/release artifacts that do not belong in git stay in build output.
- **`docs/discussions/`** — on-demand durable clarification record for complex decisions (multi-round clarification, alternative comparison, adjudication process). Process record, not a rule source; any adopted conclusion is written back to the owning requirement/design/architecture doc. There is no `decisions/` directory.
- **`docs/bugs/`** — completed non-obvious bug knowledge (root cause, diagnosis, fix, regression proof) with no live status. An issue is not moved here automatically; write a bug note only when it meets the bug-note bar and link the two.
- `ppts/` is not a standard category (format directory, legacy fix-on-touch).

## Hard Rules For Normative Docs

These rules exist because normative docs that accumulate history stop being readable as a baseline, and every adapted project historically drifted into violations.

1. **No changelogs.** A normative doc must not contain a changelog, revision history, "变更记录", or dated update section. History belongs in `docs/logs/` or the closing plan.
2. **No dated headings or dated bullets.** No `## 2026-xx-xx` sections; no `- 2026-xx-xx: ...` entries. If you need to record when something changed, write a log entry and (if durable) a lesson.
3. **No narrative of past states.** Write what IS, not what "used to be" or "was previously". Migration stories go to `docs/analysis/` or `docs/logs/`.
4. **Update in place, do not version.** Never create `xxx-v2.md` next to `xxx.md`. Supersede by editing, or archive the old file (human decision only).
5. **One fact, one surface.** A rule is stated in exactly one owner doc; other docs link to it. Restating "because it is also relevant here" is the top source of silent divergence.

Enforcement: `tools/check-doc-timeliness.mjs` checks configured syntax patterns, not semantic freshness. Descendant read/traversal errors fail; only absent optional top-level targets are skipped. A genuine exemption uses exactly `<!-- timeliness: allow reason="specific reason" -->` as the first nonblank line within the first 2KB.

`tools/check-doc-references.mjs` covers current normative roots, entrypoints, registered relative skills and the source template overlay. Markdown links are local unless they use an external scheme. Backtick paths use repo-relative roots or the document's directory; bare filenames in prose are not link assertions. Placeholders and `example:` are examples; `external:` identifies another corpus; `engine:` or `$MISSION_DRIVER_HOME/` resolves in the optional local engine. `source:` and `template/` identify source-checkout-only resources. Source/add-on paths are checked when that layer exists. Mark a concrete example path with `<!-- doc-ref: example reason="filename illustration" -->`, or label its code fence `md example`; this never exempts the whole document. The guard checks existence, not anchor contents or prose accuracy.

`tools/check-docs-garbled.mjs` writes heuristic reports under `_tmp/docs-garbled-check/`. Default mode is diagnostic; `--blocking` fails for likely-garbled candidates. Neither mode certifies clean encoding.

## Bookkeeping: One Fact, One Writer

Status/bookkeeping surfaces are the files that historically caused merge conflicts and constant re-maintenance. Rules:

1. **Work-item status lives only in the roadmap checkbox.** No status table, no per-item status suffix, no icons, no "current progress" fields in `AGENTS.md`, `docs/index.md`, or `project-context.md`.
2. **Plan status lives only in the plan's own frontmatter and checkboxes.** No external plan-status ledger.
3. **The roadmap is written by exactly one step**: the closure-audit pass of the delivering plan ticks the checkbox. Drafting/review do not touch the roadmap.
   An issue's own file owns only its intake/triage/exit record; after routing, progress lives only at the carrier (roadmap work item or fixing plan) and is not copied back into the issue.
4. **Logs are append-only and per-day.** Mainline work writes `docs/logs/{year}/{month}-{day}.md`; work delivered under a roadmap in its own worktree/branch writes `docs/logs/{year}/{month}-{day}-{roadmap-slug}.md` (see `docs/age-guides/log-writing.md`). Never edit an old day's file to "update" it; append today.
5. **Plans of one roadmap live in their own directory** `docs/plans/<roadmap-slug>/` — this is the structural isolation that prevents cross-roadmap file collisions.
6. **Filename collisions are prevented by naming, not by merges**: dated/numbered names inside timeliness dirs are unique by construction.
7. **Do not create parallel ledgers** (tasks.yaml-style side files, status JSONs) that duplicate roadmap/plan state. If a machine face is needed, it must be derived (`docs/generated/`) or declared as a registry (`docs/registries/`, or the requirement-carried variant under `docs/requirements/<topic>/`) with its own schema and validator — see `docs/age-guides/evidence-registries.md`.

## Source-Of-Truth Precedence

| Question | Primary source | Notes |
| --- | --- | --- |
| What should be built now? | `docs/requirements/` | raw material in `docs/input/` (on demand); ambiguity resolved in `docs/discussions/` (on demand) |
| Current app behavior? | `docs/design/` | requirement files drive change; stable behavior converges into design |
| Current technical structure? | `docs/architecture/` | boundaries, module responsibilities, cross-cutting rules |
| Database truth? | the project's model/schema files | docs only interpret |
| API contract? | schema/route definition files | docs only interpret |
| How is this slice executed and closed? | `docs/plans/<roadmap-slug>/` | WIP is read from active plans |
| External integration truth? | the integration's own contract artifacts | OpenAPI/protobuf/SDK files; docs only interpret |
| Environment and deployment truth? | deployment/config files (IaC, env templates, CI) | docs describe intent, files define reality |
| What unresolved problems need triage? | `docs/issues/` | record format and lifecycle in `docs/age-guides/issue-writing.md` |
| What happened, and when? | `docs/logs/` | then `docs/audits/`, `docs/bugs/` |
| What machine-readable authoritative data exists? | `docs/registries/` | schema + validator under `tools/` |
| What derived indexes/reports exist? | `docs/generated/` | read-only and regenerable; never hand-edit |
| What should future sessions learn? | `docs/skills/`, `docs/lessons/` | promotion ladder: repeated lesson → skill prompt → check script |

## Legacy Or Stale-Docs Mode

When part of the normative baseline is known-stale (a doc lags the implementation and the fix is queued):

1. AI defaults to `plan-first` (or tighter) for work in the stale area — never `implement` against a known-stale owner doc.
2. The stale state is made explicit: mark the affected section in the owner doc (e.g. `> stale: pending <work-item>`), or open a roadmap work item to fix it. Silent tolerance is not allowed.
3. If code and normative doc conflict, do not silently pick a side: either fix the doc in the same change, or record the conflict as a work item before proceeding.
4. Stale-doc conflicts on protected areas escalate to human review regardless of autonomy level.

On conflict: the owner doc for the question wins; code and normative docs must not silently diverge — either fix the doc or fix the code in the same change, and record the decision. When two docs both claim ownership, that is itself a defect: pick one owner and turn the other into a link.

## Default Skeleton And On-Demand Directories

Default skeleton (created by the template, keep even if sparse):

```
docs/
├── index.md            # router; registers every directory created
├── context/            # project-context.md, codebase-map.md, ai-autonomy-policy.md
├── age-guides/         # AGE workflow & record-format norms (project-independent)
├── roadmaps/           # roadmap files (one per dimension) + README
├── plans/<roadmap>/    # execution plans, isolated per roadmap
├── requirements/       # synthesized implementation-ready requirements
├── design/             # app-layer owner docs
├── architecture/       # technical owner docs + cross-cutting standards
├── audits/             # stored audit records (non-trivial only)
├── lessons/            # numbered durable lessons
├── analysis/           # investigations, tradeoffs, rejected directions
├── bugs/               # completed regression notes (no live status)
├── logs/{year}/        # daily dev log
└── skills/{common,frontend,java}/  # reusable prompt/method shelves
```

On-demand (create only when the first real content exists; do not ship empty shells):

| Directory | Create when | Naming |
| --- | --- | --- |
| `docs/issues/` | an unresolved issue needs intake/triage (external report or AI-discovered finding) | `ISS-NNNN-<slug>.md`; format in `docs/age-guides/issue-writing.md` |
| `docs/handbook/` | the project authors operational know-how (runbook, walkthrough, field guide, domain tutorial, query-routing manual) | stable name; optional topic subdirs |
| `docs/discussions/` | a requirement ambiguity needs a durable clarification record | `YYYY-MM-DD-HHmm-topic.md` |
| `docs/input/` | raw external material (PM notes, cards, prototypes) must be kept | keep original name, add date prefix if ambiguous |
| `docs/testing/` | manual/exploratory testing needs durable records | `YYYY/MM-DD.md` |
| `docs/references/` | reference material **collected from outside this project** (doc transcriptions, corpus/vendor research, external stack guides) | stable name |
| `docs/registries/` | manually maintained authoritative machine-readable data with a schema + validator | stable registry name; schema/validator in `tools/` |
| `docs/generated/` | a derived index/report is regenerated from docs sources or registries | stable derived name; mark generated |
| `docs/retrospectives/` | a landed result materially missed expectation and the pipeline needs diagnosis | `YYYY-MM-DD-HHmm-topic.md` |
| `docs/examples/` | copyable skeletons prove their value | `.example.md` suffix |
| `docs/archive/` | a human decides a doc is inactive | keeps original relative path |
| `guide/<audience>-guide/` (repo root, sibling of `docs/`) | the repo's product output is consumed/implemented by others and needs external docs | `dev-guide/`, `user-guide/`, `impl-guide/` |

When you create one of these, add its role to `docs/index.md` Directory Roles in the same change.

Placement precedence when a document fits more than one bucket:

1. Binding technical rule → `docs/architecture/`; app-visible behavior baseline → `docs/design/`; requirement synthesis → `docs/requirements/`.
2. Unresolved issue needing triage → `docs/issues/`; completed non-obvious regression knowledge → `docs/bugs/`; method/record format → `docs/age-guides/`.
3. Project-authored operational know-how → `docs/handbook/`; externally collected material → `docs/references/`; consumer-facing product docs → `guide/`.
4. Authoritative machine-readable registry data → `docs/registries/` (or `docs/requirements/<topic>/` for the requirement-carried variant); derived read-only output → `docs/generated/`.
5. Anything else that is process history → `docs/logs/` or `docs/analysis/`; pre-AGE legacy dirs stay fix-on-touch until touched.

## Volume Partitioning (Year Subdirectories)

Timeliness directories grow at very different rates. Partition by year **only where the historical volume proves it matters** (adapted projects produced 300–1200+ files/year here):

| Directory | Partition | Trigger |
| --- | --- | --- |
| `docs/audits/` | `{year}/` from the start (`docs/audits/2026/...`) | highest-volume record class |
| `docs/logs/` | `{year}/` from the start (established) | daily files accumulate fast |
| `docs/testing/` | `{year}/` when created | follows the logs pattern |
| `docs/bugs/` | flat until ~100 notes, then migrate into `{year}/` (by note date) | identity-referenced library; partition late |
| `docs/plans/` | per-roadmap subdirectories (established) | partition by roadmap, not by year |
| `docs/analysis/` `docs/lessons/` `docs/requirements/` | flat, no partition | topic/identity-referenced; low volume |

Rules: partition at creation time where mandated; migrate an existing flat directory in one mechanical move (update inbound references, run the doc-reference checker), never file-by-file. Do not invent deeper nesting (no `{year}/{month}/` for records — grep-ability dies; the only exception is logs' per-day files, which are already single-day units).

## Naming Conventions (Quick Copy Set)

```text
docs/logs/2026/05-21.md
docs/logs/2026/05-21-frontend-ui.md               # roadmap-scoped worktree log
docs/testing/2026/05-21.md
docs/discussions/2026-05-21-0900-user-management-scope.md
docs/analysis/2026-05-21-1030-auth-strategy-comparison.md
docs/audits/2026/2026-05-21-1410-document-audit-user-management.md
docs/roadmaps/frontend-ui-roadmap.md              # stable name — no date prefix (roadmapPath references it)
docs/plans/frontend-ui/2026-05-21-1530-user-list-plan.md
docs/requirements/2026-05-21-1100-order-refund-flow.md
docs/retrospectives/2026-05-21-1630-checkout-prototype-gap.md
docs/bugs/01-order-status-double-submit.md        # numbered library style
docs/bugs/2026-05-21-0000-login-token-loop.md     # dated style — either is fine, pick one per repo
docs/issues/ISS-0042-checkout-retry-loop.md      # stable issue ID + slug
docs/handbook/deploy-walkthrough.md               # stable handbook name
docs/registries/issues.yaml                       # authoritative registry data
docs/generated/doc-index.md                       # derived read-only report
```

Bug notes are timeliness but referenced by identity: numbered names if the library will grow, dated names otherwise. Roadmap files carry **no date prefix**: a roadmap is a living status surface referenced by stable paths (mission `roadmapPath`, plan `mission` frontmatter, AGENTS routing); its currency is carried by checkbox state, not by the filename.

## Archive

Files move to `docs/archive/` only by human decision, keeping their original relative path. AI agents never archive automatically; when a referenced file is missing, check `docs/archive/` before concluding it does not exist.

## Legacy Dirs, Domain Subdirs, And Doc-Library Repos

Three fleet-reality rules that keep classification unambiguous:

1. **Fix-on-touch, not bulk migration.** Legacy non-standard dirs inherited from pre-AGE layouts (`docs/process/`, `migration/`, `experiments/`, `research/`, `ppts/`, `opencode/`, `articles/`, ...) are NOT mass-migrated. When a file inside one is touched, it moves to its standard home (analysis/, references/, design/, ...) and the dir shrinks. Bulk moves are high-churn/low-value.
2. **Domain/topic dirs nest; ledgers register.** Topic subdirectories are allowed INSIDE a functional dir (`docs/architecture/flow-designer/`) but not as unknown top-level dirs under docs/. Project **data-storage dirs** (annotation stores, registries, generated outputs tied to conventions in architecture/, e.g. `annotations/`, `registries/`, `generated/`) may live at docs/ top level only if registered in `docs/index.md` Directory Roles with one ownership line; machine-generated ones should be gitignored or marked generated.
3. **Doc-library repos are a declared exception.** A repo whose `docs/` is itself external-facing product documentation (a docs library, e.g. a platform's user-guide/dev-guide/tutorial tree) predates and transcends this layout: treat the bulk of such docs as `guide/`-equivalent content, keep the AGE install surface (`age-guides/`, `architecture/`, ...) alongside it, and record the mapping in that repo's index — do not force-migrate the library into this taxonomy.

## Workspace Hygiene

- The only sanctioned scratch directory is `_tmp/` (gitignored). Do not create `tmp/`, `.tmp/`, or root-level scratch files; do not leave crash logs or generated data files at the repo root.
- One-off scripts used by a change live in the plan directory or `_tmp/`, never at the root.
