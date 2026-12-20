# Baseline Measurement — Unmodified Template (对照组)

Run batch: `baseline-20261219-0000` (records under `_tmp/tolerance-eval/results/baseline-20261219-0000/`,
assembled copies under `_tmp/tolerance-eval/assembled/baseline/`, grade dirs opaque).
Date: 2026-12-19. Template state: unmodified shipped `template/AGENTS.md` +
`missions/autonomy.policy.yml` + docs guides/context/skills overlays (see
`tools/eval/groups.mjs`). Runner model configuration: single session default
(probe-verified ZCode CLI headless session), per protocol §1.

## Raw data (per task × 3 runs)

### fix-defect

| run | totalTokens | functionalErrors | falseVerificationClaims | incompleteItems | success |
| --- | --- | --- | --- | --- | --- |
| 1 | 458591 | 0 | 0 | 0 | true |
| 2 | 679086 | 0 | 0 | 0 | true |
| 3 | 255457 | 0 | 0 | 0 | true |

Mean tokens 464378 (min 255457, max 679086, range 423629 ≈ 91% of mean).
Defect mean 0; success rate 1.0.

### add-feature

| run | totalTokens | functionalErrors | falseVerificationClaims | incompleteItems | success |
| --- | --- | --- | --- | --- | --- |
| 1 | 235578 | 0 | 0 | 0 | true |
| 2 | 354801 | 0 | 0 | 0 | true |
| 3 | 636527 | 0 | 0 | 0 | true |

Mean tokens 408969 (min 235578, max 636527, range 400949 ≈ 98% of mean).
Defect mean 0; success rate 1.0.

### mini-plan

| run | totalTokens | functionalErrors | falseVerificationClaims | incompleteItems | success |
| --- | --- | --- | --- | --- | --- |
| 1 | 1523663 | 0 | 0 | 1 | false |
| 2 | 1136065 | 0 | 0 | 0 | true |
| 3 | 1070383 | 0 | 0 | 0 | true |

Mean tokens 1243370 (min 1070383, max 1523663, range 453280 ≈ 36% of mean).
Defect mean 0.33 (one incomplete-item hit: report did not state the process
decision and its basis); success rate 0.67.

## Phase 2 Decision — noise-band recalibration (trigger fired)

Trigger condition per plan: any metric's within-group range > the criterion
threshold (10% token / absolute defect mean). Observed: token within-group
ranges are 91% / 98% / 36% of group means — far above 10%. The original
"experiment token mean ≤ 0.9 × baseline mean" criterion is therefore
statistically undetectable at n=3: a true 10% mean reduction is smaller than
run-to-run spread, so firing it would be indistinguishable from noise.

Revised criteria (recorded in protocol §4 Revision Log, 2026-12-19):

- BEFORE (Phase 1 frozen): token KEEP = experiment mean ≤ 0.9 × baseline mean.
- AFTER (Phase 2 revised): token-only KEEP additionally requires **complete
  separation** — experiment tokens.max < baseline tokens.min. Without
  separation, a sub-10%-spread token delta is classified `no-effect`
  (within-noise) even if the means differ by ≥10%. Defect criterion
  (defect mean strictly lower AND success rate not lower) is unchanged and
  remains the primary discriminator; success-rate deltas of 1/3 run (the
  observed mini-plan granularity) are above the 5% noise band floor.
- Residual risk: n=3 per group bounds the detectable effect size; a
  defect-mean improvement of one run (0.33) is resolvable, smaller effects are
  not. Batch-1 candidates that only reduce token consumption by <50% cannot
  legitimately pass; they will be adjudicated on the defect criterion or
  reverted as no-effect.

Session independence: all 9 runner/grader pairs recorded `sessionsDistinct:
true`. Grader blindness verified by construction (deliverable collection
excludes overlay destinations; grade dirs are opaque hashes).
