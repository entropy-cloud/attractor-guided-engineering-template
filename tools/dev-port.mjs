import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';

/**
 * Stable per-worktree dev-server port derivation for AGE workspaces.
 *
 * Multiple agent sessions run the same project from sibling git worktrees.
 * A hardcoded dev port (vite 5173, preview 4173, custom) makes every
 * worktree fight over one port: vite silently increments to 5174/5175 and
 * agents/e2e runs attach to whichever worktree's server won — cross-session
 * HMR then injects one session's edits into another session's running page.
 *
 * This helper derives a port from the resolved worktree root (the first
 * ancestor holding `.git` or `pnpm-workspace.yaml`), so the port is stable
 * per worktree, distinct across worktrees (with high probability), and
 * identical no matter which subdirectory a session starts from.
 */

export const PORT_BASE = 5173;
export const PORT_RANGE = 200;

const WORKTREE_MARKERS = ['.git', 'pnpm-workspace.yaml'];

/** Walk up from startDir to the first ancestor holding a worktree marker. */
export function resolveWorktreeRoot(startDir = process.cwd()) {
  let current = resolve(startDir);
  for (;;) {
    for (const marker of WORKTREE_MARKERS) {
      const candidate = join(current, marker);
      if (existsSync(candidate)) return current;
    }
    const parent = resolve(current, '..');
    if (parent === current) return current; // filesystem root fallback
    current = parent;
  }
}

/**
 * Port = base + first 48 bits of sha256(rootPath) mod range.
 * 48-bit truncation (not full-digest mod) keeps the arithmetic in the safe
 * integer range and matches the reference implementation this convention was
 * extracted from. Stable per resolved path: move the worktree, get a new
 * port; rename nothing, keep the port.
 */
export function deriveDevServerPort(rootPath, options = {}) {
  const base = typeof options.base === 'number' ? options.base : PORT_BASE;
  const range = typeof options.range === 'number' ? options.range : PORT_RANGE;
  const root = resolve(rootPath ?? process.cwd());
  if (!isAbsolute(root) || !existsSync(root) || !statSync(root).isDirectory()) {
    throw new Error(`dev-port: root is not an existing directory: ${root}`);
  }
  const digest = createHash('sha256').update(root).digest('hex');
  return base + (parseInt(digest.slice(0, 16), 16) % range);
}

/** Resolve the effective dev port for a start dir: AGE_DEV_PORT env wins. */
export function resolveDevServerPort(startDir = process.cwd(), env = process.env) {
  const override = Number(env.AGE_DEV_PORT ?? env.FLUX_DEV_PORT ?? env.PORT);
  if (Number.isInteger(override) && override > 0 && override < 65536) return override;
  return deriveDevServerPort(resolveWorktreeRoot(startDir), optionsFromEnv(env));
}

function optionsFromEnv(env) {
  const out = {};
  if (env.AGE_DEV_PORT_BASE) out.base = Number(env.AGE_DEV_PORT_BASE);
  if (env.AGE_DEV_PORT_RANGE) out.range = Number(env.AGE_DEV_PORT_RANGE);
  return out;
}

const REGISTRY_FILENAME = 'dev-port-registry.json';

function registryPath(env = process.env) {
  return (
    env.AGE_DEV_PORT_REGISTRY ??
    join(env.HOME ?? env.USERPROFILE ?? process.cwd(), '.age', REGISTRY_FILENAME)
  );
}

function readRegistry(env = process.env) {
  try {
    const raw = readFileSync(registryPath(env), 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeRegistry(map, env = process.env) {
  const target = registryPath(env);
  const parent = resolve(target, '..');
  mkdirSync(parent, { recursive: true });
  writeFileSync(target + '.tmp', JSON.stringify(map, null, 2) + '\n');
  renameSync(target + '.tmp', target);
}

function isPortBound(port, host = '127.0.0.1') {
  return new Promise((resolveProbe) => {
    const net = import('node:net').then(({ createServer }) => {
      const server = createServer();
      server.once('error', () => {
        server.close(() => resolveProbe(true));
        resolveProbe(true);
      });
      server.listen(port, host, () => {
        server.close(() => resolveProbe(false));
      });
    });
  });
}

/**
 * Full allocation: derived preferred port, machine-level registry so a
 * worktree keeps its port across restarts, and a live bind-probe so two
 * worktrees never share a port even when they allocate concurrently.
 * Async because of the bind probe; consumers (vite configs) may await.
 */
export async function allocateDevServerPort(startDir = process.cwd(), env = process.env) {
  const override = Number(env.AGE_DEV_PORT ?? env.FLUX_DEV_PORT ?? env.PORT);
  if (Number.isInteger(override) && override > 0 && override < 65536) return override;
  const root = resolveWorktreeRoot(startDir);
  const preferred = deriveDevServerPort(root, optionsFromEnv(env));
  const registry = readRegistry(env);
  if (registry[root] && !(await isPortBound(registry[root]))) return registry[root];
  const taken = new Set(
    Object.entries(registry)
      .filter(([key]) => key !== root)
      .map(([, port]) => port),
  );
  let port = preferred;
  while (taken.has(port) || (await isPortBound(port)))
    port = ((port - PORT_BASE + 1) % PORT_RANGE) + PORT_BASE;
  registry[root] = port;
  writeRegistry(registry, env);
  return port;
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const startDir = process.argv[2] ?? process.cwd();
  const asJson = process.argv.includes('--json');
  try {
    const port = await allocateDevServerPort(startDir);
    const root = resolveWorktreeRoot(startDir);
    if (asJson) {
      console.log(JSON.stringify({ port, root }));
    } else {
      console.log(`${port}`);
    }
  } catch (error) {
    console.error(`dev-port: ${error.message}`);
    process.exitCode = 1;
  }
}
