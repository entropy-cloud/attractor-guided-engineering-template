---
name: nop-git
description: Daily git discipline for this repository. Use for all git operations — commits, branching, rebase, history search, merge conflicts, worktrees, sparse-checkout, partial clone, and related build/verification discipline. Load before running any git command.
---

# Git Discipline

## Committing

1. **Review what you actually staged** — `git diff --cached` before every commit. Never commit from assumption; the diff is the truth.
2. **Small, honest slices**: a planned delivery is one independently accepted plan = one local delivery commit, coordinated as specified in `docs/guides/roadmap-goal-execution.md`. A no-plan low-risk fix remains one coherent small commit. Never mix unrelated work — but see **Shared files across concurrent plans** below for the legal way to carry more than one plan's hunks.
3. **Message format**: conventional-commit style, imperative mood, first line ≤ 72 chars; scope carries the roadmap context when one exists (e.g. `feat(template): ... (template-consumer WI3)`). The body, when present, is organized: what changed and why (1–3 bullets or short paragraphs), then boundaries/limitations if any. When the change's full verification suite ran green, append the verification status line (e.g. `Verification: pnpm test exit=0`) with commands from `docs/context/project-context.md` — future debugging relies on these known-good baselines.
4. **Never stage**: `.env`, secrets, keys, crash logs (`hs_err_pid*.log`), generated data files, `_tmp/` content. If a scratch file is needed as evidence, put it in the plan directory or `docs/testing/`. When one of these was staged by accident, unstage it **and fix the root cause**: add the pattern to `.gitignore` (or move the file) in the same commit, so the next `git add .` cannot repeat the mistake.
5. Pre-commit hooks may run document checks — read their output; do not `--no-verify` past a failure without understanding it.

### Shared files across concurrent plans

Several accepted plans often land hunks in one owner doc (`docs/design/feature-inventory.md`,
`docs/architecture/module-boundaries.md`, a roadmap). **That is normal, not a defect** — the owner doc is
one surface by design. What matters is that a reader can tell whose hunk is whose, and that nothing
*unaccepted* rides along.

**Default — declare and substantiate** (cheaper, and it is the repo's own shared-surface discipline):

- Commit the file once, with every hunk that belongs to an **accepted** plan. Never split out of fear
  of co-location.
- In the body, name the co-carried work explicitly, per plan:
  `Also carries <plan-id> hunks (§42 裁定列 / carrier pointer), accepted at #audit-…: <file>:<lines>.`
- The substantiation is mechanical, not narrative: each named co-carrier must have a `- accepted #audit-…`
  receipt and a passing verification line in its own plan file. If one does not, its hunks are
  **unaccepted** and must not be committed — that is the only hard line.
- Logs and the plan receipts carry the durable attribution; the commit body carries the point-in-time
  attribution. Together they answer "why is this file in this commit" without a bespoke split.

**Strict split — only when isolation is the point.** Split when a reviewer or an external consumer must be
able to revert one plan's hunks independently (contract change to be cherry-picked, a surface to hand to
another repo, an experiment that may be dropped). Then either:

- `git apply` a single hunk (`git diff HEAD -- <file> > /tmp/all.patch`, extract the one `@@` block, apply
  it to a clean file), or
- take the whole plan in its own worktree (see **Concurrent plan execution** below) so the file is never shared
  at all.

**Anti-patterns** (each has actually happened here): staging a whole shared file "because it is my plan's
file" and sweeping in an unaccepted plan's edits; splitting a file by hand-editing it back to HEAD and
losing another plan's hunk; treating a perfectly clean per-plan diff as a delivery requirement when the
owner doc is shared by design.

## Branching

- **主仓库检出目录必须永远停在 main**（硬规则，用户裁定 2026-12-10 重申）：主目录不得检出任何临时/工作分支，也不得处于 detached HEAD。分支工作一律在自己的 worktree 目录里进行（one directory, one branch），主目录只承载 main。
- The **main branch is the primary workplace**. Work directly on main for small and medium changes; use a short-lived branch only for non-trivial plans that need isolation or review gating.
- Branches are disposable: delete after merge.

## Worktrees

Default: **do not use worktrees.** The main checkout is the working surface.

When parallel isolated work is genuinely required:

```bash
git worktree add ../worktrees/<repo>-<topic>   # sibling of the main checkout, never inside it
```

- The `worktrees/` directory sits **next to** the repository, not inside it; it must never be committed or appear inside the repo tree.
- **One directory, one branch — never switch branches inside an existing directory**（用户裁定 2026-11-28）：每个工作树目录对应唯一分支；需要另一分支 = 另建工作树，绝不在已有目录里 `checkout`/`switch` 换支。并行会话靠"目录↔分支"的固定绑定避免互相踩踏（`main` 被某工作树检出时，其他会话经 `git -C <该工作树>` 代跑 merge，不得抢检）。
- Remove the worktree (`git worktree remove`) promptly after the work merges, then delete its branch too (`git branch -d <branch>`) — the worktree and its branch share one lifecycle. Do not accumulate stale worktrees or orphan branches.

### Concurrent plan execution: batch review, single execution, batch audit

**Default is one shared worktree.** Worktree-per-plan multiplies the cold-build cost (each pays a full
`.nop-ib`/`target` warm-up) and multiplies merge-back work, for very little gain — the real parallelism is in
*review* and *audit*, which are read-only.

The shape that pays off:

- **Batch review** — one reviewer, several pending drafts in one dispatch, per-plan verdicts.
- **Single execution** — the coordinator drives one mutating change at a time; see the concurrency rule below.
- **Batch audit** — one auditor, several executed plans, each against its own diff/payload.

**Concurrency rule: avoid *inevitable* overlap, not all overlap.** Two executors may work at the same time
whenever their edits will merge cleanly and neither is mid-way through breaking the build.

- **Disjoint files: free.** No coordination needed.
- **Same compile unit but disjoint files: fine** — `-am`/workspace linking is not a reason to serialize by
  itself. Building is what matters, and concurrent *compiles* are handled by the build service's lane.
- **Same file: serialize.** Two agents editing one file will produce an inevitable conflict, and the loser's
  edits vanish on the next save. This is the one case that must not run concurrently.
- **Overlapping read-modify-write of one derived artifact** (a generated catalog, a frozen matrix, a snapshot
  file): serialize, or split the artifact so each writer owns its own slice.
- **Long uncompilable stretches still block verification** for anyone who needs that unit. That is a timing
  cost, not a reason to forbid concurrency: keep the red window short, and let the other agent use a narrow
  check on its own files meanwhile. If you cannot restore compilability within a couple of steps, park the
  work (`_tmp/<plan>-wip/`) and restore the tree.
- Review, audit, and doc-only plans may always run in parallel — they do not build.

**Split a worktree off only when it actually pays**: a long-running experiment that would keep the shared
tree red, a diff that must be revertable independently, or a dependency bump that needs a clean baseline.
Then follow the rules above and warm it (see **Warming a new worktree (nop-ib)**). Note a plan that edits
`pom.xml` changes the baseline for everyone in the shared tree — that is the clearest reason to isolate.

Delivery from a shared worktree is the normal path: snapshot at the moment of commit, and declare (rather
than split out) hunks another agent landed in the same file — see **Shared files across concurrent plans**.

### Warming a new worktree (nop-ib)

A fresh worktree starts cold: no `target/`, no `.nop-ib/`, so the first `ib check` pays a full Maven
delegation. Warm it from a worktree on the **same commit** before doing build work:

```bash
# in the new worktree: import straight from the worktree that already has a fresh model
~/nop-ib/bin/ib state import --from /path/to/source-worktree --with-target
~/nop-ib/bin/ib status                               # expect "model: ok"; STALE → ib model refresh

~/nop-ib/bin/ib state worktrees                      # which sibling worktrees have state?
```

The two-step form (`state export <dir> --with-target` then `state import <dir> --with-target`)
still works when the worktrees are on different machines or the source must not be touched again.

- Export only from a fresh model (`ib status` = `model: ok`); exporting a stale model just spreads the staleness.
- Poms must match between the two worktrees — otherwise the imported model is stale **by design**, and the
  honest fix is `ib model refresh`.
- `state` rides the same per-project lane as compile/test, so it cannot capture a half-written state.
- **Run `ib model refresh` in the source worktree before exporting** — it rebuilds the model *and* resets the source-snapshot baseline. Exporting from a stale baseline makes the destination report hundreds of changed files and fall back to Maven; confirm `ib status` shows `model: ok` and `changed files: 0` first.
- **`--with-target` is what actually avoids Maven.** Restoring only `.nop-ib` still triggers a full Maven delegation, because the cold cost is compiled output rather than the model. `--with-target` carries each module's `target/` minus a small blacklist (`*.jar`, `*.jar.original`, `*.exec`, `surefire-reports/`, `site/`, `__pycache__/`); everything else rides along.
- Transfer is by **hardlink** on the same filesystem (zero copy) and degrades to a real copy across volumes. A 46-module project measured ~120 MB / ~25 s to export, ~1.7 s to import, after which the first `ib check` runs with no Maven at all.

## Large repos (nop-entropy-class): slim worktrees — verified 2026-12-20, git 2.54

Measured on the local nop-entropy bare checkout (`.bare`, 466 MB pack, ~35k tracked files = **0.49 GiB source**; the 84 GB working copy is `_tmp/` + `target/` build residue, *not* what a worktree pays):

| Setup | On-disk cost | Checkout | `git status` |
| --- | --- | --- | --- |
| Full worktree | 585 MB | 6.2 s | 0.49 s |
| worktree + sparse cone (`nop-core-framework nop-auth docs`) | 61 MB | 0.2 s | 0.19 s |
| fresh `file://` partial clone (`blob:none`) + same sparse set | 50 MB total | 0.6 s | — |

Rules (all confirmed by the run above):

1. `git worktree add` never duplicates the object store — each worktree only pays for its checkout. Minimize the *checkout*, not the repo.
2. Sparse recipe (order matters — `--no-checkout` first, then set the cone, then checkout):
   ```bash
   git worktree add --no-checkout ../worktrees/<repo>-<topic> -b <branch>
   cd ../worktrees/<repo>-<topic>
   git sparse-checkout init --cone
   git sparse-checkout set <module-a> <module-b>   # cone includes ancestor paths, so root pom.xml stays
   git checkout
   ```
   Sparse index (Git 2.32+) is on by default under cone mode; `index.sparse` stays unset.
3. Cone mode **silently tolerates nonexistent directory names** — it lists them but materializes nothing. Verify with `find . -type f | wc -l` or `du -sh` after checkout, not by the exit code of `sparse-checkout set`.
4. Partial clone (`--filter=blob:none`) works for fresh clones of a large repo when a worktree-per-task would otherwise pay full checkout cost. Two traps verified here:
   - **Local-path clones silently ignore `--filter`** (and `file://` clones fail with "filtering not recognized by server") unless the *source* repo sets `uploadpack.allowFilter=true` (set → clone → unset). GitHub/Gitee already support the filter remotely, so `git clone --filter=blob:none https://gitee.com/canonical-entropy/nop-entropy.git` needs no server config.
   - After a partial clone, always check the filter took: `git config remote.origin.partialclonefilter` must print `blob:none` (and `remote.origin.promisor` = `true`).
5. `git clone --filter=tree:0` (treeless) is browse/review-only — never build from it.
6. Git 2.52+ ships `git backfill` (experimental) to bulk-complete a partial clone after the fact; prefer it over accumulating one-off lazy fetches when a worktree grows permanent duties.
7. A fresh slim worktree is build-cold: warm it per **Warming a new worktree (nop-ib)** before any build gate claim.
8. **Module-scope builds are the default in worktree branches** (user ruling 2026-12-20). Unless the task explicitly asks for it, never run full-repo `mvn install` / `mvn test` / `mvn compile` in a worktree — build and test only the modules the task touches (`mvn -pl <module> -am test` for module + its dependencies, or via `ib check` per module). A module gate is the closing gate for module-scoped work; the full-repo run happens once at delivery when the change touches a shared entry point (see **Verification Before Commit**), not as a worktime habit. Sparse-checkout worktrees make this natural: keep only the modules in scope and the full-repo temptation disappears.

## Rebase & History

1. Rebase local unpushed commits freely (`git rebase -i @{u}`) to clean up before sharing. Without an upstream, rebase against the merge-base: `git rebase -i $(git merge-base main HEAD)`. Sessions without an interactive editor drive `-i` non-interactively via the sequence editor — squash the last two commits: `GIT_SEQUENCE_EDITOR="sed -i '2s/^pick/squash/'" git rebase -i HEAD~2`.
2. **Never rewrite pushed/shared history** (`push --force`, `rebase` over shared commits) without an explicit human decision — and then prefer `--force-with-lease`.
3. Resolve conflicts on the branch that is being rebased/merged; understand both sides (`git log -p <file>`, `git blame`) before picking hunks — never resolve by "take mine".

## History Search Recipes

```bash
git log --oneline -- <path>            # what happened to a file
git log -S "<string>" --oneline        # when a string appeared/disappeared
git log -p --follow -- <file> | head   # inspect a file's evolution
git blame -L <a>,<b> -- <file>         # who/which commit owns these lines
git show <sha> --stat                  # what a commit touched
```

## Verification Before Commit

- **Narrow filters are not a green.** `-Dtest='A,B,C'` / a single test class proves only what it named. If the
  change touches a shared entry point (an argument parser, a dispatch table, a catalog), the honest proof is
  the **module** suite. Use narrow filters for the fast inner loop, then run the module gate before you
  record a passing verification line.
- **A run that selected zero tests is a failure**, not a pass. Check the `run=` / `Tests run:` count is > 0.
- **Never kill a suite you intend to cite.** A killed run reports as a fork crash; that number is worthless
  and must be discarded, not explained away.
- **A leftover `target/` can fake a failure.** `NoClassDefFoundError` on a class that clearly exists is
  usually stale `test-classes` from a rename — reproduce in isolation before declaring a defect.
- Record the command and its real totals in the plan's `## Verification`; the commit body's `Verification:`
  line cites the same run. Never write a verification line for a run you did not execute.

## Hygiene

- `git status` before and after any non-trivial operation; no orphan files left behind.
- Stash with a message (`git stash push -m "wip: <what>"`); drop stashes you cannot name the purpose of.
- If the repo feels wrong, `git fsck` + `git status` before any repair command; never run destructive repairs (`reset --hard`, `clean -fd`) without listing what would be lost first.

## Cross-Repo Fixes (upstream/downstream)

When a defect found in a downstream repo roots in upstream code:

- Register the defect in the discovering repo's ledger with an explicit unlock condition ("upstream fix + repin + retest") — never silent.
- Fix in the **upstream repo**, in a dedicated worktree branch (`wt/<topic>`); never patch upstream code inside the downstream repo.
- The fix commit carries anchor tests — that is the evidence downstream consumes when repinning.
- Downstream repin = minimal known-good baseline + cherry-pick of the fix commit; never blindly follow upstream HEAD (it carries unrelated in-flight work).
- The fix must be **published on an upstream branch the downstream can fetch** — main, or your long-lived dev branch/fork when you lack main rights. Worktree-only state (temporary version bumps) never rides along; worktree + branch go after publication/merge (one lifecycle, as above).
- Repin timing is downstream's own verification call; the published fix commit hash (later its merge hash) anchors the blocked entries' unlock condition — clear them one by one by retest.
