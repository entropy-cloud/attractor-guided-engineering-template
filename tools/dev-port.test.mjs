import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  allocateDevServerPort,
  deriveDevServerPort,
  PORT_BASE,
  PORT_RANGE,
  resolveDevServerPort,
  resolveWorktreeRoot,
} from './dev-port.mjs';

const tempDirs = [];
/** Every fixture root carries a `.git` marker so path resolution stops there. */
function makeWorktreeFixture(prefix = 'dev-port-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  writeFileSync(join(dir, '.git'), 'gitdir: fixture');
  tempDirs.push(dir);
  return dir;
}

test.afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

test('derived port stays in [base, base+range) and is stable per root', () => {
  const root = makeWorktreeFixture();
  const a = deriveDevServerPort(root);
  const b = deriveDevServerPort(root);
  assert.equal(a, b);
  assert.ok(a >= PORT_BASE && a < PORT_BASE + PORT_RANGE, `port ${a} out of range`);
});

test('resolution walks up to the nearest worktree marker', () => {
  const root = makeWorktreeFixture();
  const nested = join(root, 'apps', 'web', 'deep');
  mkdirSync(nested, { recursive: true });
  assert.equal(resolveWorktreeRoot(nested), root);
});

test('pnpm-workspace.yaml marker is honored', () => {
  const root = mkdtempSync(join(tmpdir(), 'dev-port-ws-'));
  tempDirs.push(root);
  writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages:\n  - tools\n');
  const nested = join(root, 'tools', 'inner');
  mkdirSync(nested, { recursive: true });
  assert.equal(resolveWorktreeRoot(nested), root);
});

test('distinct fixture roots derive deterministic ports inside range (64-bit truncation)', () => {
  // NOTE: hash-mod collisions are possible at small N (observed live with
  // three real worktrees under a 48-bit truncation); the allocator
  // (allocateDevServerPort) is the uniqueness authority. This test only pins
  // range + determinism of the pure preference function.
  const anchors = [
    join(tmpdir(), 'dev-port-anchor-main'),
    join(tmpdir(), 'dev-port-anchor-sibling'),
  ];
  for (const anchor of anchors) mkdirSync(anchor, { recursive: true });
  tempDirs.push(...anchors);
  const p1 = deriveDevServerPort(anchors[0]);
  const p2 = deriveDevServerPort(anchors[0]);
  assert.equal(p1, p2);
  assert.ok(p1 >= PORT_BASE && p1 < PORT_BASE + PORT_RANGE);
});

test('root that is not an existing directory throws', () => {
  assert.throws(() => deriveDevServerPort('/definitely/not/a/real/dir-xyz'));
});

test('resolveDevServerPort: explicit env override wins over derivation', () => {
  const root = makeWorktreeFixture();
  const derived = deriveDevServerPort(root);
  const port = resolveDevServerPort(root, { AGE_DEV_PORT: '4299' });
  assert.notEqual(port, derived);
  assert.equal(port, 4299);
});

test('resolveDevServerPort: falls back to derivation without env', () => {
  const root = makeWorktreeFixture();
  assert.equal(resolveDevServerPort(root, {}), deriveDevServerPort(root));
});

test('invalid env port falls back to derivation', () => {
  const root = makeWorktreeFixture();
  assert.equal(resolveDevServerPort(root, { AGE_DEV_PORT: '0' }), deriveDevServerPort(root));
  assert.equal(resolveDevServerPort(root, { AGE_DEV_PORT: '99999' }), deriveDevServerPort(root));
  assert.equal(resolveDevServerPort(root, { AGE_DEV_PORT: 'abc' }), deriveDevServerPort(root));
});

test("allocateDevServerPort: registry keeps a worktree's port across calls and avoids cross-worktree reuse", async () => {
  const registry = join(makeWorktreeFixture(), '..', 'registry.json');
  const rootA = makeWorktreeFixture();
  const rootB = makeWorktreeFixture();
  const env = { AGE_DEV_PORT_REGISTRY: registry };
  const a1 = await allocateDevServerPort(rootA, env);
  const a2 = await allocateDevServerPort(rootA, env);
  assert.equal(a1, a2, 'same root keeps the same port');
  const b = await allocateDevServerPort(rootB, env);
  assert.notEqual(a1, b, 'distinct roots must not share a port');
  const parsed = JSON.parse(readFileSync(registry, 'utf8'));
  assert.equal(parsed[rootA], a1);
  assert.equal(parsed[rootB], b);
});

test('allocateDevServerPort: env override wins and bypasses the registry', async () => {
  const registry = join(makeWorktreeFixture(), '..', 'registry.json');
  const root = makeWorktreeFixture();
  const port = await allocateDevServerPort(root, {
    AGE_DEV_PORT_REGISTRY: registry,
    AGE_DEV_PORT: '4299',
  });
  assert.equal(port, 4299);
  const parsed = JSON.parse(readFileSync(registry, 'utf8'));
  assert.equal(parsed[root], undefined, 'override must not register the root');
});
