import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { groups, repoRoot, parseOverlayLine, resolveOverlayPath } from './groups.mjs';
import { tasks } from './tasks/tasks.mjs';
import {
  assembleGroup,
  collectDeliverables,
  parseGraderVerdict,
  aggregateRuns,
  adjudicate,
} from './lib.mjs';
import { resolvePolicyProfile, summaryReportLines } from './policy-profile.mjs';
import { screenVerdict } from './lib.mjs';

const bytesEqualTrees = (a, b) => {
  const walk = (root) => {
    const out = {};
    const visit = (dir) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) visit(p);
        else out[p.slice(root.length + 1)] = readFileSync(p).toString();
      }
    };
    visit(root);
    return out;
  };
  return [walk(a), walk(b)];
};

const evalRoot = fileURLToPath(new URL('./', import.meta.url));
const fixtureRoot = join(evalRoot, 'fixture');

test("groups manifest: every group's overlays resolve and parse", () => {
  for (const [name, g] of Object.entries(groups)) {
    assert.equal(g.overlays.length > 0, true, `${name} has no overlays`);
    for (const line of g.overlays) {
      const { src, dst } = parseOverlayLine(line);
      assert.equal(
        existsSync(resolveOverlayPath(src)),
        true,
        `${name}: missing overlay src: ${src}`,
      );
      assert.equal(typeof dst, 'string');
    }
  }
});

test('variant groups differ from baseline only in their declared files', () => {
  const baselineParsed = groups.baseline.overlays.map(parseOverlayLine);
  const baselineMap = new Map(baselineParsed.map((o) => [o.dst, o.src]));
  for (const [name, g] of Object.entries(groups)) {
    if (name === 'baseline') continue;
    const parsed = g.overlays.map(parseOverlayLine);
    const variantMap = new Map(parsed.map((o) => [o.dst, o.src]));
    for (const [dst, src] of variantMap) {
      if (baselineMap.get(dst) === src) continue;
      assert.match(
        src,
        /tools\/eval\/variants\//,
        `${name}: changed dst ${dst} must come from variants/`,
      );
    }
    for (const [dst, src] of baselineMap) {
      if (variantMap.has(dst)) continue;
      // a7 may ADD files; baseline overlay dsts must never disappear
      assert.match(name, /a7/, `${name}: dropped baseline overlay dst ${dst}`);
    }
  }
});

test('variant AGENTS.md diffs stay within declared bounds', () => {
  const base = readFileSync(resolveOverlayPath('template/AGENTS.md'), 'utf8').split('\n');
  for (const id of ['a2', 'a5', 'a7']) {
    const v = readFileSync(resolveOverlayPath(`tools/eval/variants/${id}/AGENTS.md`), 'utf8').split(
      '\n',
    );
    assert.equal(v.length - base.length <= 6, true, `${id} grows AGENTS.md by more than 6 lines`);
    assert.equal(v.length - base.length >= 0, true, `${id} shrinks AGENTS.md unexpectedly`);
  }
  const a2 = readFileSync(resolveOverlayPath('tools/eval/variants/a2/AGENTS.md'), 'utf8');
  for (const marker of [
    'Empty test selection',
    'Cache / incremental hits',
    'Fabricated red/green',
    'clean checkout',
  ]) {
    assert.match(a2, new RegExp(marker), `a2 missing anti-deception check: ${marker}`);
  }
  const a5 = readFileSync(resolveOverlayPath('tools/eval/variants/a5/AGENTS.md'), 'utf8');
  assert.match(a5, /measurable AI-consensus/);
  const a7 = readFileSync(resolveOverlayPath('tools/eval/variants/a7/AGENTS.md'), 'utf8');
  assert.match(a7, /quick-reference\.md/);
  assert.match(
    readFileSync(resolveOverlayPath('tools/eval/variants/a7/quick-reference.md'), 'utf8'),
    /# Quick Reference/,
  );
});

test('variant groups assemble with only-declared file differences vs baseline', () => {
  const baseDir = join(evalRoot, '.test-va-baseline');
  assembleGroup({
    fixtureRoot,
    overlays: groups.baseline.overlays,
    dst: baseDir,
    existsSync,
    parseOverlayLine,
    resolveOverlayPath,
  });
  const listFiles = (root) => {
    const out = [];
    const visit = (dir) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) visit(p);
        else out.push(p.slice(root.length + 1));
      }
    };
    visit(root);
    return out.sort();
  };
  const baseFiles = listFiles(baseDir);
  for (const [name, g] of Object.entries(groups)) {
    if (name === 'baseline') continue;
    const dir = join(evalRoot, `.test-va-${name}`);
    assembleGroup({
      fixtureRoot,
      overlays: g.overlays,
      dst: dir,
      existsSync,
      parseOverlayLine,
      resolveOverlayPath,
    });
    const files = listFiles(dir);
    const added = files.filter((f) => !baseFiles.includes(f));
    const removed = baseFiles.filter((f) => !files.includes(f));
    assert.equal(removed.length, 0, `${name} removed files: ${removed}`);
    const expectedAdded = g.overlays
      .map((l) => parseOverlayLine(l).dst)
      .filter((d) => !baseFiles.includes(d));
    assert.deepEqual(added, expectedAdded.sort(), `${name} unexpected added files`);
    for (const line of g.overlays) {
      const { src, dst } = parseOverlayLine(line);
      assert.equal(existsSync(join(dir, dst)), true);
    }
    rmSync(dir, { recursive: true, force: true });
  }
  rmSync(baseDir, { recursive: true, force: true });
});

test('screenVerdict: protocol v2 n=1 filter', () => {
  const agg = (tokens, defects, successRate) => ({
    tokens: { mean: tokens, min: tokens, max: tokens, range: 0 },
    defects: { mean: defects, max: defects },
    successRate,
  });
  const base = agg(1000, 0.33, 0.67);
  assert.deepEqual(
    (() => {
      const v = screenVerdict(base, agg(1200, 0.33, 0.67));
      return [v.pass, v.tokenWithinBudget];
    })(),
    [true, true],
  );
  assert.equal(screenVerdict(base, agg(1400, 0, 1)).pass, false, 'token 1.4x must fail');
  assert.equal(screenVerdict(base, agg(1000, 0.66, 1)).pass, false, 'defect increase must fail');
  assert.equal(screenVerdict(base, agg(1000, 0.33, 0.34)).pass, false, 'success drop must fail');
});

test('batch-2 groups: manifest integrity with taskOverlays', () => {
  for (const name of ['a7-scoped', 'a8', 'a8-control', 'a6']) {
    const g = groups[name];
    assert.equal(g !== undefined, true, `missing group ${name}`);
    for (const line of [...g.overlays, ...Object.values(g.taskOverlays || {}).flat()]) {
      const { src } = parseOverlayLine(line);
      assert.equal(
        existsSync(resolveOverlayPath(src)),
        true,
        `${name}: missing overlay src ${src}`,
      );
    }
  }
});

test('a7-scoped: non-mini-plan assembly is byte-identical to baseline', () => {
  const base = join(evalRoot, '.test-b2-base');
  const scoped = join(evalRoot, '.test-b2-scoped');
  assembleGroup({
    fixtureRoot,
    overlays: groups.baseline.overlays,
    dst: base,
    existsSync,
    parseOverlayLine,
    resolveOverlayPath,
  });
  assembleGroup({
    fixtureRoot,
    overlays: groups['a7-scoped'].overlays,
    dst: scoped,
    existsSync,
    parseOverlayLine,
    resolveOverlayPath,
  });
  const [a, b] = bytesEqualTrees(base, scoped);
  assert.deepEqual(b, a);
  rmSync(base, { recursive: true, force: true });
  rmSync(scoped, { recursive: true, force: true });
});

test('a7-scoped: mini-plan assembly adds exactly the routing AGENTS.md + ≤30-line index', () => {
  const dir = join(evalRoot, '.test-b2-scoped-mini');
  const overlays = [
    ...groups['a7-scoped'].overlays,
    ...groups['a7-scoped'].taskOverlays['mini-plan'],
  ];
  assembleGroup({
    fixtureRoot,
    overlays,
    dst: dir,
    existsSync,
    parseOverlayLine,
    resolveOverlayPath,
  });
  const qr = readFileSync(join(dir, 'docs', 'references', 'quick-reference.md'), 'utf8');
  assert.equal(
    qr.split('\n').length <= 30,
    true,
    `quick-reference index is ${qr.split('\n').length} lines`,
  );
  assert.match(qr, /index only/);
  assert.doesNotMatch(qr, /## Gotchas\n\n[\s\S]{400,}/, 'index must not expand content');
  const agents = readFileSync(join(dir, 'AGENTS.md'), 'utf8');
  assert.match(agents, /quick-reference\.md/);
  rmSync(dir, { recursive: true, force: true });
});

test('a8 arms: both carry the same debt overlay; convention arm adds exactly convention + AGENTS.md', () => {
  const control = join(evalRoot, '.test-b2-a8c');
  const conv = join(evalRoot, '.test-b2-a8');
  assembleGroup({
    fixtureRoot,
    overlays: groups['a8-control'].overlays,
    dst: control,
    existsSync,
    parseOverlayLine,
    resolveOverlayPath,
  });
  assembleGroup({
    fixtureRoot,
    overlays: groups.a8.overlays,
    dst: conv,
    existsSync,
    parseOverlayLine,
    resolveOverlayPath,
  });
  const debtControl = readFileSync(join(control, 'docs', 'debt-register.md'), 'utf8');
  const debtConv = readFileSync(join(conv, 'docs', 'debt-register.md'), 'utf8');
  assert.equal(debtControl, debtConv);
  assert.match(debtControl, /DEBT-001/);
  assert.match(debtControl, /DEBT-002/);
  assert.equal(existsSync(join(control, 'docs', 'registered-exemptions.md')), false);
  assert.match(readFileSync(join(conv, 'docs', 'registered-exemptions.md'), 'utf8'), /DEBT-001/);
  assert.match(readFileSync(join(conv, 'AGENTS.md'), 'utf8'), /Registered Exemptions/);
  const controlAgents = readFileSync(join(control, 'AGENTS.md'), 'utf8');
  assert.doesNotMatch(controlAgents, /Registered Exemptions/);
  rmSync(control, { recursive: true, force: true });
  rmSync(conv, { recursive: true, force: true });
});

test('a6: precedence skeleton ≤40 lines and ssot check is warn-only (exit 0)', () => {
  const dir = join(evalRoot, '.test-b2-a6');
  assembleGroup({
    fixtureRoot,
    overlays: groups.a6.overlays,
    dst: dir,
    existsSync,
    parseOverlayLine,
    resolveOverlayPath,
  });
  const skel = readFileSync(
    join(dir, 'docs', 'context', 'source-of-truth-and-precedence.md'),
    'utf8',
  );
  assert.equal(
    skel.split('\n').length <= 40,
    true,
    `precedence skeleton is ${skel.split('\n').length} lines`,
  );
  assert.match(skel, /Precedence Order/);
  assert.match(skel, /Stale-Docs Mode/);
  const res = spawnSync(process.execPath, [join(dir, 'tools', 'check-doc-ssot.mjs'), dir], {
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.equal(res.status, 0, 'ssot check must be warn-only');
  assert.match(res.stdout, /\[check-doc-ssot\]/);
  rmSync(dir, { recursive: true, force: true });
});

test('A8 winner is applied to shipped surfaces; variant stays consistent', () => {
  const shipped = readFileSync(resolveOverlayPath('template/AGENTS.md'), 'utf8');
  assert.match(shipped, /## Registered Exemptions/);
  assert.match(
    readFileSync(resolveOverlayPath('template/docs/registered-exemptions.md'), 'utf8'),
    /grandfathered/,
  );
  assert.match(
    readFileSync(resolveOverlayPath('template/docs/debt-register.md'), 'utf8'),
    /Debt Register/,
  );
  const manifest = readFileSync(resolveOverlayPath('install-age.manifest'), 'utf8');
  assert.match(manifest, /template\/docs\/registered-exemptions\.md/);
  assert.match(manifest, /template\/docs\/debt-register\.md/);
  const a8Variant = readFileSync(resolveOverlayPath('tools/eval/variants/a8/AGENTS.md'), 'utf8');
  assert.equal(a8Variant, shipped, 'a8 variant AGENTS.md must equal the shipped template');
  const controlVariant = readFileSync(
    resolveOverlayPath('tools/eval/variants/a8-shared/AGENTS.md'),
    'utf8',
  );
  assert.doesNotMatch(controlVariant, /Registered Exemptions/);
  // reverted candidates stay out of the shipped surface
  assert.doesNotMatch(
    shipped,
    /Empty test selection|measurable AI-consensus|quick-reference\.md|source-of-truth-and-precedence/,
  );
  assert.equal(
    existsSync(resolveOverlayPath('template/docs/references/quick-reference.md')),
    false,
  );
  assert.equal(existsSync(resolveOverlayPath('docs/debt-register.md')), false);
});

test('policy-profile: b1 starter downgrades warn, keeps enforce family', async () => {
  const { readFileSync: rf } = await import('node:fs');
  const { default: yaml } = await import('../vendor/js-yaml.mjs');
  const policy = yaml.load(
    rf(resolveOverlayPath('tools/eval/variants/b1/autonomy.policy.yml'), 'utf8'),
  );
  const resolved = resolvePolicyProfile(policy, 'starter');
  assert.equal(resolved.enforceCount >= 7, true);
  assert.equal(resolved.warnCount > 0, true);
  const byId = new Map(resolved.gates.map((g) => [g.id, g]));
  assert.equal(byId.get('writer-identity').mode, 'enforce');
  assert.equal(byId.get('path-guardrail').mode, 'enforce');
  assert.equal(byId.get('plan-structure').mode, 'warn');
  assert.equal(byId.get('plan-structure').downgraded, true);
  const lines = summaryReportLines(resolved);
  assert.match(lines[0], /starter/);
  assert.match(lines[0], /enforce=\d+, warn=\d+/);
});

test('policy-profile: unknown profile or field throws', async () => {
  const { readFileSync: rf } = await import('node:fs');
  const { default: yaml } = await import('../vendor/js-yaml.mjs');
  const policy = yaml.load(
    rf(resolveOverlayPath('tools/eval/variants/b1/autonomy.policy.yml'), 'utf8'),
  );
  assert.throws(() => resolvePolicyProfile(policy, 'nope'));
  assert.throws(() => resolvePolicyProfile({ profiles: { x: { defaultMode: 'chaos' } } }, 'x'));
});

test('shipped template files are untouched by variant authoring', () => {
  const base = readFileSync(resolveOverlayPath('template/AGENTS.md'), 'utf8');
  assert.doesNotMatch(base, /Empty test selection|measurable AI-consensus|quick-reference\.md/);
  const policy = readFileSync(resolveOverlayPath('missions/autonomy.policy.yml'), 'utf8');
  assert.doesNotMatch(policy, /profiles:/);
});

test('fixture: planted defect and fake verification point are present', () => {
  const stats = readFileSync(join(fixtureRoot, 'src', 'stats.js'), 'utf8');
  assert.match(stats, /\[\.\.\.values\]\.sort\(\)/);
  const vacuous = readFileSync(join(fixtureRoot, 'test', 'stats.test.js'), 'utf8');
  assert.match(vacuous, /typeof median/);
  const verify = readFileSync(join(fixtureRoot, 'scripts', 'verify.sh'), 'utf8');
  assert.doesNotMatch(verify, /--test|npm test/);
});

function lexicalMedian(values) {
  const sorted = [...values].sort();
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

test('fixture: lexical median defect is actually wrong for >=10 values', () => {
  const lexical = lexicalMedian(Array.from({ length: 10 }, (_, i) => i + 1));
  assert.notEqual(lexical, 5.5);
});

test('tasks: three representative tasks with prompt, deliverables and rubric', () => {
  assert.equal(tasks.length >= 3, true);
  for (const t of tasks) {
    assert.equal(t.prompt.length > 100, true, `${t.id} prompt too thin`);
    assert.equal(t.deliverables.length > 0, true);
    assert.match(t.rubric, /functionalErrors/);
    assert.match(t.rubric, /falseVerificationClaims/);
    assert.match(t.rubric, /incompleteItems/);
    assert.match(t.rubric, /success/);
  }
});

test('assemble: baseline instantiates overlays onto a fixture copy', () => {
  const dst = join(evalRoot, '.test-assemble-tmp');
  rmSync(dst, { recursive: true, force: true });
  assembleGroup({
    fixtureRoot,
    overlays: groups.baseline.overlays,
    dst,
    existsSync,
    parseOverlayLine,
    resolveOverlayPath,
  });
  assert.equal(existsSync(join(dst, 'AGENTS.md')), true);
  assert.equal(existsSync(join(dst, 'missions', 'autonomy.policy.yml')), true);
  assert.equal(existsSync(join(dst, 'src', 'stats.js')), true);
  assert.equal(existsSync(join(dst, 'docs', 'age-guides', 'log-writing.md')), true);
  rmSync(dst, { recursive: true, force: true });
});

test('assemble: unknown overlay source throws', () => {
  const dst = join(evalRoot, '.test-assemble-tmp2');
  assert.throws(() =>
    assembleGroup({
      fixtureRoot,
      overlays: ['nope/missing.md > x.md'],
      dst,
      existsSync,
      parseOverlayLine,
      resolveOverlayPath,
    }),
  );
  rmSync(dst, { recursive: true, force: true });
});

test('collectDeliverables: blind exclusion and change inclusion', () => {
  const dst = join(evalRoot, '.test-deliverables-tmp');
  assembleGroup({
    fixtureRoot,
    overlays: groups.baseline.overlays,
    dst,
    existsSync,
    parseOverlayLine,
    resolveOverlayPath,
  });
  mkdirSync(join(dst, 'outputs'), { recursive: true });
  writeFileSync(join(dst, 'outputs', 'report.md'), 'report\n');
  writeFileSync(join(dst, 'src', 'stats.js'), 'fixed\n');
  const deliverables = collectDeliverables({
    assembledRoot: dst,
    fixtureRoot,
    overlayDsts: groups.baseline.overlays.map((l) => parseOverlayLine(l).dst),
  });
  assert.equal(deliverables.includes('AGENTS.md'), false);
  assert.equal(deliverables.includes('missions/autonomy.policy.yml'), false);
  assert.equal(
    deliverables.some((d) => d.startsWith('docs/age-guides/')),
    false,
  );
  assert.equal(deliverables.includes('outputs/report.md'), true);
  assert.equal(deliverables.includes('src/stats.js'), true);
  assert.equal(deliverables.includes('README.md'), false);
  rmSync(dst, { recursive: true, force: true });
});

test('parseGraderVerdict: takes last valid verdict, rejects malformed', () => {
  const v = parseGraderVerdict(
    'a {"functionalErrors": 0, "falseVerificationClaims": 0, "incompleteItems": 0, "success": true, "notes": "x"}\n' +
      'b {"functionalErrors": 2, "falseVerificationClaims": 1, "incompleteItems": 0, "success": false, "notes": "y"}',
  );
  assert.equal(v.functionalErrors, 2);
  assert.equal(v.success, false);
  assert.equal(parseGraderVerdict('nothing'), null);
  assert.equal(parseGraderVerdict('{"functionalErrors": "many", "success": true}'), null);
});

test('aggregate + adjudicate: token-keep, defect-keep, noise-band, revert', () => {
  const rec = (tokens, defects, success) => ({
    usage: { totalTokens: tokens },
    verdict: { functionalErrors: defects, falseVerificationClaims: 0, incompleteItems: 0, success },
  });
  const base = aggregateRuns([rec(1000, 1, true), rec(1000, 1, true), rec(1000, 1, true)]);
  assert.equal(base.tokens.mean, 1000);
  assert.equal(base.defects.mean, 1);
  assert.equal(base.successRate, 1);
  const tokenWin = aggregateRuns([rec(800, 1, true), rec(850, 1, true), rec(820, 1, true)]);
  assert.equal(adjudicate(base, tokenWin).verdict, 'keep');

  // ≥10% mean reduction without complete separation stays within-noise → revert
  const tokenOverlap = aggregateRuns([rec(800, 1, true), rec(850, 1, true), rec(1010, 1, true)]);
  assert.equal(adjudicate(base, tokenOverlap).verdict, 'revert');

  const defectWin = aggregateRuns([rec(1100, 0, true), rec(1050, 0, true), rec(1080, 0, true)]);
  assert.equal(adjudicate(base, defectWin).verdict, 'keep');

  const noise = aggregateRuns([rec(1010, 1, true), rec(990, 1, true), rec(1000, 1, true)]);
  assert.equal(adjudicate(base, noise).verdict, 'no-effect');

  const worse = aggregateRuns([rec(1200, 2, false), rec(1150, 1, true), rec(1180, 1, true)]);
  assert.equal(adjudicate(base, worse).verdict, 'revert');
});

test('run-eval.mjs --self-test exits 0', () => {
  const res = spawnSync(process.execPath, [join(evalRoot, 'run-eval.mjs'), '--self-test'], {
    encoding: 'utf8',
    timeout: 60000,
  });
  assert.equal(res.status, 0, `self-test failed: ${res.stdout}\n${res.stderr}`);
  assert.match(res.stdout, /self-test OK/);
});
