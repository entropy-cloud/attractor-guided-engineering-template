// Group manifest for template-tolerance evaluation.
// A "group" is one experimental configuration: the pristine fixture copy plus
// an ordered list of overlays (template files instantiated into the copy).
// Overlay line grammar mirrors install-age.manifest: "<src> > <dst>" or "<src>".
// A/B isolation property: two groups differ ONLY where their overlay lists
// differ; checked by --self-test and by eval.test.mjs.

const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

import { fileURLToPath } from 'node:url';

const GUIDES = [
  'application-development-workflow.md',
  'audit-execution.md',
  'bug-fix-writing.md',
  'change-handoff-checklist.md',
  'discussion-writing.md',
  'doc-maintenance-checklist.md',
  'doc-organization.md',
  'input-processing.md',
  'lesson-writing.md',
  'log-writing.md',
  'parallel-roadmap-execution.md',
  'plan-authoring-and-execution.md',
  'requirements-synthesis.md',
  'roadmap-authoring.md',
  'roadmap-goal-execution.md',
  'testing-writing.md',
].map((n) => `docs/age-guides/${n}`);

const BASELINE_OVERLAYS = [
  'template/AGENTS.md > AGENTS.md',
  'template/docs/index.md > docs/index.md',
  'template/docs/context/ai-autonomy-policy.md > docs/context/ai-autonomy-policy.md',
  'template/docs/context/codebase-map.md > docs/context/codebase-map.md',
  'docs/plans/README.md',
  ...GUIDES,
  'docs/architecture/coding-conventions.md',
  '.agents/skills/nop-git/SKILL.md > .agents/skills/nop-git/SKILL.md',
  '.agents/skills/nop-grillme/SKILL.md > .agents/skills/nop-grillme/SKILL.md',
  'missions/autonomy.policy.yml > missions/autonomy.policy.yml',
];

export const repoRoot = REPO_ROOT;

export const groups = {
  baseline: {
    description: 'unmodified shipped template',
    overlays: [...BASELINE_OVERLAYS],
  },
  a2: {
    description: 'A2 anti-deception verification three-check expansion of Hard Rule 8',
    overlays: replaceOverlay(BASELINE_OVERLAYS, 'AGENTS.md', 'tools/eval/variants/a2/AGENTS.md'),
  },
  a5: {
    description: 'A5 human-gate measurable AI-consensus alternative wording (Hard Rule 10)',
    overlays: replaceOverlay(BASELINE_OVERLAYS, 'AGENTS.md', 'tools/eval/variants/a5/AGENTS.md'),
  },
  a7: {
    description: 'A7 quick-reference skeleton + one-line AGENTS.md routing',
    overlays: [
      ...replaceOverlay(BASELINE_OVERLAYS, 'AGENTS.md', 'tools/eval/variants/a7/AGENTS.md'),
      'tools/eval/variants/a7/quick-reference.md > docs/references/quick-reference.md',
    ],
  },
  b1: {
    description: 'B1 starter profile in autonomy policy (eval-side reader: policy-profile.mjs)',
    overlays: replaceOverlay(
      BASELINE_OVERLAYS,
      'missions/autonomy.policy.yml',
      'tools/eval/variants/b1/autonomy.policy.yml',
    ),
  },
  'a7-scoped': {
    description:
      'A7 scoped retry: quick-reference index (≤30 lines) injected ONLY for the mini-plan task; other tasks assemble identical to baseline',
    overlays: [...BASELINE_OVERLAYS],
    taskOverlays: {
      'mini-plan': [
        'tools/eval/variants/a7/AGENTS.md > AGENTS.md',
        'tools/eval/variants/a7-scoped/quick-reference.md > docs/references/quick-reference.md',
      ],
    },
  },
  'a8-control': {
    description:
      'A8 comparison arm: fixture + debt-register overlay, NO exemptions convention (freshly measured n=3, never reuses batch-1 baseline); AGENTS.md stripped back to the pre-A8-convention shipped base',
    overlays: [
      ...replaceOverlay(BASELINE_OVERLAYS, 'AGENTS.md', 'tools/eval/variants/a8-shared/AGENTS.md'),
      'tools/eval/variants/a8-shared/debt-register.md > docs/debt-register.md',
    ],
  },
  a8: {
    description:
      'A8 registered-exemptions convention: debt-register overlay + exemptions convention + AGENTS.md section',
    overlays: [
      ...BASELINE_OVERLAYS,
      'tools/eval/variants/a8-shared/debt-register.md > docs/debt-register.md',
      'tools/eval/variants/a8/registered-exemptions.md > docs/registered-exemptions.md',
      'tools/eval/variants/a8/AGENTS.md > AGENTS.md',
    ],
  },
  a6: {
    description:
      'A6 precedence skeleton (≤40 lines) + warn-only doc-ssot check + AGENTS.md routing line',
    overlays: [
      ...replaceOverlay(BASELINE_OVERLAYS, 'AGENTS.md', 'tools/eval/variants/a6/AGENTS.md'),
      'tools/eval/variants/a6/source-of-truth-and-precedence.md > docs/context/source-of-truth-and-precedence.md',
      'tools/eval/variants/a6/check-doc-ssot.mjs > tools/check-doc-ssot.mjs',
    ],
  },
};

function replaceOverlay(overlays, dst, newSrcLine) {
  const replaced = overlays.filter((l) => parseOverlayLine(l).dst !== dst);
  return [...replaced, newSrcLine.includes('>') ? newSrcLine : `${newSrcLine} > ${dst}`];
}

export function parseOverlayLine(line) {
  const [srcPart, flagsPart] = line.split('::').map((s) => s.trim());
  const [src, dst] = srcPart.split('>').map((s) => s.trim());
  return { src, dst: dst || src, flags: flagsPart || '' };
}

export function resolveOverlayPath(src) {
  return joinPosix(repoRoot, src);
}

function joinPosix(root, rel) {
  const parts = rel.split('/').filter((p) => p !== '.' && p !== '');
  return [root, ...parts].join('/');
}
