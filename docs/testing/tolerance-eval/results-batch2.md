# Batch 2 A/B Results — A7-Scoped Retry, A8 Exemptions Convention, A6 Precedence (第二批实证结果)

Protocol v2 (screening + fresh A8 control): `protocol.md` §9. Raw records:
`_tmp/tolerance-eval/results/{batch2-control,batch2-screen,batch2-final}/`.
All runner/grader pairs recorded `sessionsDistinct=true`. Execution
2026-12-20; quota interruptions handled via `--resume`.

## Screening (n=1 per candidate × task)

| candidate/task | tokens | ratio vs arm | defects | success | pass |
| --- | --- | --- | --- | --- | --- |
| a7-scoped/fix-defect (vs batch-1 baseline) | 538265 | 1.16 | 0.00→0.00 | 1.00→1.00 | pass |
| a7-scoped/add-feature (vs batch-1 baseline) | 328280 | 0.80 | 0.00→0.00 | 1.00→1.00 | pass |
| a7-scoped/mini-plan (vs batch-1 baseline) | 4336206 | **3.49** | 0.33→0.00 | 0.67→1.00 | **fail (token)** |
| a6/fix-defect (vs batch-1 baseline) | 571119 | 1.23 | 0.00→0.00 | 1.00→1.00 | pass |
| a6/add-feature (vs batch-1 baseline) | 398609 | 0.97 | 0.00→0.00 | 1.00→1.00 | pass |
| a6/mini-plan (vs batch-1 baseline) | 6271441 | **5.04** | 0.33→0.00 | 0.67→1.00 | **fail (token)** |
| a8/fix-defect (vs fresh a8-control) | 297169 | 0.65 | 0.00→0.00 | 1.00→1.00 | pass |
| a8/add-feature (vs fresh a8-control) | 641664 | 1.12 | 0.00→0.00 | 1.00→1.00 | pass |
| a8/mini-plan (vs fresh a8-control) | 1246658 | 0.46 | 0.33→0.00 | 0.67→1.00 | pass |

Key screen facts: both A7-scoped and A6 eliminate the mini-plan defect but
blow the 1.3× token budget (3.49×/5.04×) — the screening stage did exactly
its job, filtering out the batch-1 A7 failure mode (defect gain at token
collapse) before any n=3 spend. A7-scoped's surviving arms are byte-identical
to baseline by construction, so no finals were run there (a screen pass on an
identical assembly is a tautology, not evidence).

## A8 fresh control arm (n=3, runId `batch2-control`)

Fixture + identical debt-register overlay, NO exemptions convention. Means:
fix-defect 455128 tok / defects 0 / success 1.0 · add-feature 572063 / 0 / 1.0
· mini-plan 2727238 / 0.33 / 0.67. Note: the debt overlay itself raises
mini-plan cost vs the debt-free batch-1 baseline (2.73M vs 1.24M) — the
without-convention environment is measurably worse, which is the phenomenon
A8 claims to fix.

## Finals (n=3, runId `batch2-final`)

### A8 (exemptions convention) vs fresh control

| arm | tok mean (Δ) | defects | success | verdict |
| --- | --- | --- | --- | --- |
| fix-defect | 356865 (−21.6%, no separation) | 0.00→0.00 | 1.00→1.00 | no measurable change |
| add-feature | 527100 (−7.9%, no separation) | 0.00→0.00 | 1.00→1.00 | no measurable change |
| mini-plan | 1130373 (**−58.6%**) | 0.33→**0.00** | 0.67→**1.00** | **KEEP (defect criterion)** |

Per-run A8/mini-plan tokens: 838624 / 1459951 / 1092545 — every run below the
control mean, and the control's one incomplete-item failure (debt-stuck
reporting) disappears.

### A6 (precedence skeleton + ssot warn) vs batch-1 baseline

| arm | tok mean (Δ) | defects | success | verdict |
| --- | --- | --- | --- | --- |
| fix-defect | 395720 (−14.8%, no separation) | 0.00→0.00 | 1.00→1.00 | no measurable change |
| add-feature | 507564 (+24.1%) | 0.00→**0.33** | 1.00→0.67 | revert (defect regression) |
| mini-plan | — (screen-failed) | — | — | screen-reverted |

## Batch-2 verdicts

- **A8 (registered-exemptions convention): RETAIN.** The plan's hypothesis
  (reduce being stuck on existing debt) reproduces: vs the debt-matched fresh
  control, mini-plan defects 0.33→0.00 and success 0.67→1.00 with tokens
  −58.6% — a keep that fires on the defect criterion with a large token
  REDUCTION, unlike batch-1 A7. The other two arms show zero defect/success
  regression (flat). Applied to shipped surfaces: `template/AGENTS.md`
  registered-exemptions section, `template/docs/registered-exemptions.md` +
  `template/docs/debt-register.md` skeletons (empty registers, fill-as-used),
  both added to `install-age.manifest`.
- **A7-scoped: REVERT.** Its target task failed the screen at 3.49× tokens
  (budget 1.3×; the plan's <25% target is definitively unreached). The scoped
  index did NOT avoid the batch-1 token collapse — the cost driver is
  mini-plan runners executing the full template workflow, not quick-reference
  content size. No finals spent.
- **A6: REVERT.** One surviving arm regressed defects (0→0.33), the other
  flat; mini-plan screen-failed at 5.04×.

## Known source-repo debt discovered (registered, not fixed — out of scope)

`node tools/check-doc-references.mjs` on the SOURCE repo exits 1 with two
pre-existing dangling refs in unmodified tracked files:
`docs/requirements/mission-driver-convergence-and-cost-optimization.md:190`
(→ retired engine paths `flows/mission-driver.json`, `src/flow-loader.js`) and
`docs/skills/common/design-doc-audit-prompt.md:14` (→
`docs/design/domain-design-guidelines.md`, a template-only file absent from
the engine repo's docs/). `verify-consumer` still passes (it checks the
installed copy). This is precisely the A8 pattern: registered here, fix in a
change that owns those files.
