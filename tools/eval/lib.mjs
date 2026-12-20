import { readdirSync, readFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

// Copies the pristine fixture into dst, then applies overlays in order.
// Later overlays may overwrite earlier ones (variant groups replace baseline files).
export function assembleGroup({
  fixtureRoot,
  overlays,
  dst,
  existsSync,
  parseOverlayLine,
  resolveOverlayPath,
}) {
  copyDir(fixtureRoot, dst);
  for (const line of overlays) {
    const { src, dst: dstRel } = parseOverlayLine(line);
    const srcAbs = resolveOverlayPath(src);
    if (!existsSync(srcAbs)) {
      throw new Error(`overlay source missing: ${src}`);
    }
    const dstAbs = join(dst, dstRel);
    mkdirSync(dirname(dstAbs), { recursive: true });
    copyFileSync(srcAbs, dstAbs);
  }
  return dst;
}

function copyDir(src, dst) {
  mkdirSync(dst, { recursive: true });
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    const s = join(src, entry.name);
    const d = join(dst, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else copyFileSync(s, d);
  }
}

const EXCLUDED_DIRS = new Set(['node_modules', '.git']);

// Collects runner deliverables for blind grading: every file in the assembled
// copy except template-injected overlay destinations (blind) — unchanged
// pristine fixture files are skipped to keep the grading surface small.
export function collectDeliverables({ assembledRoot, fixtureRoot, overlayDsts }) {
  const overlaySet = new Set(overlayDsts.map((d) => d.split('\\').join('/')));
  const out = [];
  walk(assembledRoot, (absPath, relPath) => {
    if (overlaySet.has(relPath.split('\\').join('/'))) return;
    const fixtureCounterpart = join(fixtureRoot, relPath);
    try {
      if (readFileSync(absPath).equals(readFileSync(fixtureCounterpart))) return;
    } catch {
      // new file — deliverable
    }
    out.push(relPath);
  });
  return out;
}

function walk(root, cb) {
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const abs = join(dir, entry.name);
      const rel = relative(root, abs);
      if (entry.isDirectory()) {
        if (EXCLUDED_DIRS.has(entry.name)) continue;
        visit(abs);
      } else {
        cb(abs, rel);
      }
    }
  };
  visit(root);
}

export function parseGraderVerdict(text) {
  const matches = [...text.matchAll(/\{[^{}]*"functionalErrors"[^{}]*\}/g)];
  if (matches.length === 0) return null;
  let verdict = null;
  for (const m of matches) {
    try {
      const parsed = JSON.parse(m[0]);
      if (
        Number.isInteger(parsed.functionalErrors) &&
        Number.isInteger(parsed.falseVerificationClaims) &&
        Number.isInteger(parsed.incompleteItems) &&
        typeof parsed.success === 'boolean'
      ) {
        verdict = parsed;
      }
    } catch {
      // keep last valid
    }
  }
  return verdict;
}

export function aggregateRuns(records) {
  if (records.length === 0) return null;
  const nums = (f) => records.map(f);
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const tokens = nums((r) => r.usage?.totalTokens ?? 0);
  const defects = nums((r) =>
    r.verdict
      ? r.verdict.functionalErrors + r.verdict.falseVerificationClaims + r.verdict.incompleteItems
      : 0,
  );
  const successes = nums((r) => (r.verdict?.success ? 1 : 0));
  return {
    runs: records.length,
    tokens: {
      mean: mean(tokens),
      min: Math.min(...tokens),
      max: Math.max(...tokens),
      range: Math.max(...tokens) - Math.min(...tokens),
    },
    defects: { mean: mean(defects), max: Math.max(...defects) },
    successRate: mean(successes),
  };
}

export function adjudicate(baselineAgg, experimentAgg) {
  const tokenDelta =
    (experimentAgg.tokens.mean - baselineAgg.tokens.mean) / baselineAgg.tokens.mean;
  // Phase 2 revised criterion (protocol §8): a token mean reduction ≥10% only
  // counts as KEEP when the groups fully separate — n=3 baseline spread makes
  // smaller deltas indistinguishable from noise.
  const tokenSeparated = experimentAgg.tokens.max < baselineAgg.tokens.min;
  const tokenPass = tokenDelta <= -0.1 && tokenSeparated;
  const defectPass =
    experimentAgg.defects.mean < baselineAgg.defects.mean &&
    experimentAgg.successRate >= baselineAgg.successRate;
  const noiseBand =
    Math.abs(tokenDelta) < 0.05 &&
    Math.abs(experimentAgg.defects.mean - baselineAgg.defects.mean) < 0.05 &&
    Math.abs(experimentAgg.successRate - baselineAgg.successRate) < 0.05;
  let verdict = 'no-effect';
  if (noiseBand) verdict = 'no-effect';
  else if (tokenPass || defectPass) verdict = 'keep';
  else verdict = 'revert';
  return { tokenDelta, tokenSeparated, tokenPass, defectPass, noiseBand, verdict };
}

// Protocol v2 screening filter (batch-2 plan Phase 1): an n=1 run passes the
// screen when success is not lower, the defect mean is not higher, and tokens
// stay within 1.3× the comparison arm's mean. Screening is a cheap filter,
// not a verdict — survivors still go to n=3 finals under §8.
export function screenVerdict(baselineAgg, screenAgg) {
  const tokenRatio = screenAgg.tokens.mean / baselineAgg.tokens.mean;
  const successNotLower = screenAgg.successRate >= baselineAgg.successRate;
  const defectsNotIncreased = screenAgg.defects.mean <= baselineAgg.defects.mean;
  const tokenWithinBudget = tokenRatio <= 1.3;
  return {
    tokenRatio,
    successNotLower,
    defectsNotIncreased,
    tokenWithinBudget,
    pass: successNotLower && defectsNotIncreased && tokenWithinBudget,
  };
}
