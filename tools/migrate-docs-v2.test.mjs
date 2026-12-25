import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyMigration, planMigration } from './migrate-docs-v2.mjs';
import { readOrigin } from './age-drift.mjs';

const scratch = fileURLToPath(new URL('../_tmp/migrate-v2/', import.meta.url));
mkdirSync(scratch, { recursive: true });
function put(root, path, text) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text, 'utf8');
}
function fixture(t) {
  const root = mkdtempSync(join(scratch, 'case-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  put(root, 'docs/age-guides/doc-organization.md', '# Doc Organization\n');
  put(root, 'docs/manuals/deploy.md', '# Deploy\nSee [index](../index.md) and `manuals/deploy.md`.\n');
  put(root, 'docs/index.md', '# Index\n- `docs/manuals/` handbook role\n- [deploy](manuals/deploy.md)\n');
  put(root, 'AGENTS.md', 'Map: `docs/manuals/` and manuals/deploy.md\n');
  put(root, 'tools/self.mjs', 'const x = "docs/manuals";\n');
  return root;
}

test('dry-run plans manuals -> handbook with path rewrites, apply moves and rewrites', (t) => {
  const root = fixture(t);
  const plan = planMigration(root);
  assert.deepEqual(plan.moves, [['docs/manuals/deploy.md', 'docs/handbook/deploy.md']]);
  assert.ok(plan.rewrites.includes('docs/index.md'));
  assert.ok(plan.rewrites.includes('AGENTS.md'));
  assert.ok(!plan.rewrites.includes('tools/migrate-docs-v2.mjs'));
  assert.equal(existsSync(join(root, 'docs/manuals/deploy.md')), true, 'dry-run does not write');
  applyMigration(root);
  assert.equal(existsSync(join(root, 'docs/manuals')), false);
  assert.equal(readFileSync(join(root, 'docs/handbook/deploy.md'), 'utf8').includes('`handbook/deploy.md`'), true);
  assert.equal(readFileSync(join(root, 'docs/index.md'), 'utf8').includes('docs/handbook'), true);
  assert.equal(readFileSync(join(root, 'docs/index.md'), 'utf8').includes('[deploy](handbook/deploy.md)'), true);
  assert.equal(readFileSync(join(root, 'AGENTS.md'), 'utf8').includes('handbook/deploy.md'), true);
  assert.equal(readFileSync(join(root, 'tools/self.mjs'), 'utf8'), 'const x = "docs/handbook";\n');
  assert.equal(readFileSync(join(root, 'AGE_VERSION'), 'utf8'), '0.2.0\n');
  assert.equal(planMigration(root).moves.length, 0);
});

test('writes AGE_VERSION and upgrades legacy schema 1 origin to schema 2 ageVersion', (t) => {
  const root = fixture(t);
  put(root, 'tools/some.mjs', '// installed\n');
  const origin = {
    schema: 1,
    sourceHash: 'a'.repeat(64),
    options: { withPi: false, profile: 'none' },
    files: { 'tools/some.mjs': 'b'.repeat(64) },
  };
  put(root, '.age-origin.json', JSON.stringify(origin) + '\n');
  assert.equal(planMigration(root).originNeedsWrite, true);
  applyMigration(root);
  const next = JSON.parse(readFileSync(join(root, '.age-origin.json'), 'utf8'));
  assert.equal(next.schema, 2);
  assert.equal(next.ageVersion, '0.2.0');
  assert.equal(next.sourceHash, origin.sourceHash);
  assert.deepEqual(next.options, origin.options);
  assert.deepEqual(next.files, origin.files);
  assert.equal(readOrigin(root).ageVersion, '0.2.0');
  assert.equal(planMigration(root).originNeedsWrite, false);
});

test('conflict refuses without writing or moving', (t) => {
  const root = fixture(t);
  put(root, 'docs/handbook/deploy.md', 'existing');
  const before = readFileSync(join(root, 'docs/index.md'), 'utf8');
  assert.throws(() => applyMigration(root), /Destination conflicts/);
  assert.equal(existsSync(join(root, 'docs/manuals/deploy.md')), true);
  assert.equal(readFileSync(join(root, 'docs/index.md'), 'utf8'), before);
  assert.equal(existsSync(join(root, 'AGE_VERSION')), false);
});

test('unknown or newer AGE_VERSION and unknown origin schema are refused', (t) => {
  const newer = fixture(t);
  put(newer, 'AGE_VERSION', '0.3.0\n');
  assert.throws(() => planMigration(newer), /unsupported AGE_VERSION/);
  const old = fixture(t);
  put(old, 'AGE_VERSION', '0.1.0\n');
  assert.equal(planMigration(old).versionNeedsWrite, true);
  const badOrigin = fixture(t);
  put(badOrigin, '.age-origin.json', JSON.stringify({ schema: 9, sourceHash: 'a'.repeat(64), options: { withPi: false, profile: 'none' }, files: { 'x': 'b'.repeat(64) } }));
  assert.throws(() => planMigration(badOrigin), /Invalid AGE origin/);
});
