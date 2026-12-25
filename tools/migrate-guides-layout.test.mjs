import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { planMigration, applyMigration, findLegacyReferences } from './migrate-guides-layout.mjs';

function write(root, rel, content) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
}
function read(root, rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'age-guides-migration-'));
  write(root, 'docs/guides/README.md', [
    '# Guides',
    'see [roadmap](roadmap-authoring.md) and [conventions](coding-conventions.md)',
    'also [arch old](../architecture/README.md) and [self](../../docs/guides/README.md)',
    'repo path docs/guides/roadmap-authoring.md and docs/guides/coding-conventions.md',
    '"docs/guides"',
  ].join('\n'));
  write(root, 'docs/guides/roadmap-authoring.md', '# Roadmap\nSee [conventions](coding-conventions.md).\n');
  write(root, 'docs/guides/coding-conventions.md', '# Coding\nSee [guide](README.md) and [roadmap](roadmap-authoring.md).\n');
  write(root, 'docs/architecture/README.md', '[roadmap](../guides/roadmap-authoring.md) [tech](../guides/coding-conventions.md) [root](../guides/README.md)\n');
  write(root, 'docs/index.md', '| doc | `docs/guides/roadmap-authoring.md` |\n| dir | `docs/guides/` |\n');
  write(root, 'AGENTS.md', "const roots = ['docs/architecture', 'docs/guides', 'docs/context'];\n");
  write(root, 'tools/check-doc-references.mjs', "const DOC_ROOTS = ['docs/guides', 'docs/architecture'];\n");
  write(root, 'tools/migrate-guides-layout.mjs', "// keep docs/guides literal for other projects\n");
  return root;
}

test('plan + apply moves guides, rewrites absolute and relative references', () => {
  const root = fixture();
  const plan = planMigration({ root, toArchitecture: ['coding-conventions.md'] });
  assert.equal(plan.moves.get('docs/guides/README.md'), 'docs/age-guides/README.md');
  assert.equal(plan.moves.get('docs/guides/roadmap-authoring.md'), 'docs/age-guides/roadmap-authoring.md');
  assert.equal(plan.moves.get('docs/guides/coding-conventions.md'), 'docs/architecture/coding-conventions.md');

  applyMigration(plan);
  assert.equal(fs.existsSync(path.join(root, 'docs/guides')), false);
  assert.equal(read(root, 'docs/age-guides/README.md'), [
    '# Guides',
    'see [roadmap](roadmap-authoring.md) and [conventions](../architecture/coding-conventions.md)',
    'also [arch old](../architecture/README.md) and [self](README.md)',
    'repo path docs/age-guides/roadmap-authoring.md and docs/architecture/coding-conventions.md',
    '"docs/age-guides"',
  ].join('\n'));
  assert.equal(read(root, 'docs/age-guides/roadmap-authoring.md'), '# Roadmap\nSee [conventions](../architecture/coding-conventions.md).\n');
  assert.equal(read(root, 'docs/architecture/coding-conventions.md'), '# Coding\nSee [guide](../age-guides/README.md) and [roadmap](../age-guides/roadmap-authoring.md).\n');
  assert.equal(read(root, 'docs/architecture/README.md'), '[roadmap](../age-guides/roadmap-authoring.md) [tech](coding-conventions.md) [root](../age-guides/README.md)\n');
  assert.equal(read(root, 'docs/index.md'), '| doc | `docs/age-guides/roadmap-authoring.md` |\n| dir | `docs/age-guides/` |\n');
  assert.equal(read(root, 'AGENTS.md'), "const roots = ['docs/architecture', 'docs/age-guides', 'docs/context'];\n");
  assert.equal(read(root, 'tools/check-doc-references.mjs'), "const DOC_ROOTS = ['docs/age-guides', 'docs/architecture'];\n");
  assert.equal(read(root, 'tools/migrate-guides-layout.mjs'), '// keep docs/guides literal for other projects\n');
  assert.deepEqual(findLegacyReferences(root), []);
  fs.rmSync(root, { recursive: true, force: true });
});

test('destination conflict refuses to plan', () => {
  const root = fixture();
  write(root, 'docs/architecture/coding-conventions.md', 'existing');
  assert.throws(() => planMigration({ root, toArchitecture: ['coding-conventions.md'] }), /destination conflicts/);
  fs.rmSync(root, { recursive: true, force: true });
});

test('empty to-architecture keeps coding-conventions and README in guides (staying semantics)', () => {
  const root = fixture();
  const plan = planMigration({ root, toArchitecture: [] });
  assert.equal(plan.moves.get('docs/guides/coding-conventions.md'), undefined);
  assert.equal(plan.moves.get('docs/guides/roadmap-authoring.md'), 'docs/age-guides/roadmap-authoring.md');
  assert.equal(plan.keepingDir, true);
  assert.ok(plan.staying.includes('docs/guides/coding-conventions.md'));
  assert.ok(plan.staying.includes('docs/guides/README.md'));
  applyMigration(plan);
  assert.equal(fs.existsSync(path.join(root, 'docs/guides')), true);
  assert.equal(fs.existsSync(path.join(root, 'docs/age-guides/roadmap-authoring.md')), true);
  // README stayed in docs/guides; its link to the moved roadmap is re-based, the
  // link to the staying coding-conventions.md is untouched.
  assert.equal(read(root, 'docs/guides/README.md'), [
    '# Guides',
    'see [roadmap](../age-guides/roadmap-authoring.md) and [conventions](coding-conventions.md)',
    'also [arch old](../architecture/README.md) and [self](README.md)',
    'repo path docs/age-guides/roadmap-authoring.md and docs/guides/coding-conventions.md',
    '"docs/guides"',
  ].join('\n'));
  fs.rmSync(root, { recursive: true, force: true });
});

test('check reports legacy refs before migration and none after', () => {
  const root = fixture();
  assert.ok(findLegacyReferences(root).length > 0);
  applyMigration(planMigration({ root, toArchitecture: ['coding-conventions.md'] }));
  assert.deepEqual(findLegacyReferences(root), []);
  fs.rmSync(root, { recursive: true, force: true });
});

test('rewrites extensionless manifest and hook files', () => {
  const root = fixture();
  write(root, 'install-age.manifest', 'docs/guides/README.md\ndocs/guides/coding-conventions.md\n# docs/guides/doc-organization.md\n');
  write(root, 'template/install/githooks/pre-commit', '# see docs/guides/plan-authoring-and-execution.md\n');
  applyMigration(planMigration({ root, toArchitecture: ['coding-conventions.md'] }));
  assert.equal(read(root, 'install-age.manifest'), 'docs/age-guides/README.md\ndocs/architecture/coding-conventions.md\n# docs/age-guides/doc-organization.md\n');
  assert.equal(read(root, 'template/install/githooks/pre-commit'), '# see docs/age-guides/plan-authoring-and-execution.md\n');
  assert.deepEqual(findLegacyReferences(root), []);
  fs.rmSync(root, { recursive: true, force: true });
});

test('project-specific guides stay in docs/guides; cross references keep working', () => {
  const root = fixture();
  write(root, 'docs/guides/team-runbook.md', '# Runbook\nSee [plan guide](plan-authoring-and-execution.md) and `docs/guides/team-runbook.md` self.\n');
  write(root, 'docs/guides/plan-authoring-and-execution.md', '# Plans\n');
  // add a staying reference inside docs/index.md to the runbook
  write(root, 'docs/index.md', read(root, 'docs/index.md') + '| runbook | `docs/guides/team-runbook.md` |\n');
  const plan = planMigration({ root, toArchitecture: ['coding-conventions.md'] });
  assert.equal(plan.moves.get('docs/guides/team-runbook.md'), undefined);
  assert.equal(plan.keepingDir, true);
  assert.equal(plan.moves.get('docs/guides/README.md'), undefined); // README demoted with staying files
  applyMigration(plan);
  // staying file keeps its directory and its own self reference
  assert.equal(read(root, 'docs/guides/team-runbook.md'), '# Runbook\nSee [plan guide](../age-guides/plan-authoring-and-execution.md) and `docs/guides/team-runbook.md` self.\n');
  // README stayed (indexing what remains) and links to the staying runbook unchanged,
  // while its link to the moved roadmap is re-based.
  assert.match(read(root, 'docs/guides/README.md'), /\[roadmap\]\(\.\.\/age-guides\/roadmap-authoring\.md\)/);
  assert.match(read(root, 'docs/index.md'), /\| runbook \| `docs\/guides\/team-runbook\.md` \|/);
  // stale refs to moved AGE files are gone; refs to staying files are not flagged
  const hits = findLegacyReferences(root);
  assert.deepEqual(hits.filter((h) => h.includes('plan-authoring') || h.includes('coding-conventions') || h.includes('roadmap-authoring')), []);
  fs.rmSync(root, { recursive: true, force: true });
});

test('--to-references moves runbooks incl. directory subtrees to docs/references', () => {
  const root = fixture();
  write(root, 'docs/guides/team-runbook.md', '# Runbook\n');
  write(root, 'docs/guides/domain-guide/intro.md', '# Domain\nSee [runbook](../team-runbook.md).\n');
  write(root, 'docs/guides/domain-guide/deep.md', '# Deep\n');
  const plan = planMigration({ root, toArchitecture: [], toReferences: ['team-runbook.md', 'domain-guide', 'coding-conventions.md'] });
  assert.equal(plan.moves.get('docs/guides/team-runbook.md'), 'docs/references/team-runbook.md');
  assert.equal(plan.moves.get('docs/guides/domain-guide/intro.md'), 'docs/references/domain-guide/intro.md');
  assert.equal(plan.moves.get('docs/guides/domain-guide/deep.md'), 'docs/references/domain-guide/deep.md');
  applyMigration(plan);
  assert.equal(fs.existsSync(path.join(root, 'docs/guides')), false);
  assert.equal(read(root, 'docs/references/domain-guide/intro.md'), '# Domain\nSee [runbook](../team-runbook.md).\n');
  assert.deepEqual(findLegacyReferences(root), []);
  fs.rmSync(root, { recursive: true, force: true });
});

test('split mode: --src docs/references --to-handbook relocates authored handbook only', () => {
  const root = fixture();
  // simulate post-layout state: handbook pages live in docs/references, external refs alongside
  write(root, 'docs/references/field-runbook.md', '# Field Runbook\n');
  write(root, 'docs/references/vendor-notes.md', '# Vendor notes (external)\n');
  write(root, 'docs/references/domain-guide/intro.md', '# Domain\n');
  const plan = planMigration({ root, toArchitecture: [], toReferences: [], toHandbook: ['field-runbook.md', 'domain-guide'], src: 'docs/references' });
  assert.equal(plan.moves.get('docs/references/field-runbook.md'), 'docs/handbook/field-runbook.md');
  assert.equal(plan.moves.get('docs/references/domain-guide/intro.md'), 'docs/handbook/domain-guide/intro.md');
  assert.equal(plan.moves.get('docs/references/vendor-notes.md'), undefined);
  assert.equal(plan.keepingDir, true);
  applyMigration(plan);
  assert.equal(fs.existsSync(path.join(root, 'docs/handbook/field-runbook.md')), true);
  assert.equal(fs.existsSync(path.join(root, 'docs/handbook/domain-guide/intro.md')), true);
  assert.equal(fs.existsSync(path.join(root, 'docs/references/vendor-notes.md')), true);
  assert.equal(fs.existsSync(path.join(root, 'docs/references')), true); // dir kept
  fs.rmSync(root, { recursive: true, force: true });
});
