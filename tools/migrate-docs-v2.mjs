#!/usr/bin/env node
// migrate-docs-v2.mjs — AGE 0.2 docs-structure migration (zero-dep ESM).
//
// Applies the layout changes that are safe to automate:
//   - docs/manuals/ -> docs/handbook/ (files move; text references + relative
//     links are rewritten; an existing target conflicts -> refuse before writing)
//   - AGE_VERSION -> 0.2.0; when .age-origin.json exists, set schema=2 and
//     ageVersion=0.2.0 (schema 1 legacy origins are accepted, unknown schema or
//     a cross-major/newer AGE_VERSION is refused)
//
// Dry-run by default. --apply writes; --check reports whether the root is still
// missing the AGE 0.2 migration (exit 1 when work remains).

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { ORIGIN_FILE, AGE_VERSION_FILE, parseAgeVersion, readOrigin } from './age-drift.mjs';

const SELF_EXEMPT = new Set(['tools/migrate-docs-v2.mjs', 'tools/migrate-docs-v2.test.mjs']);
const TARGET_AGE_VERSION = '0.2.0';
const posix = path.posix;
const TEXT_EXTENSIONS = new Set([
  '.md', '.mdx', '.txt', '.mjs', '.cjs', '.js', '.mts', '.cts', '.ts', '.tsx', '.jsx',
  '.json', '.jsonc', '.yml', '.yaml', '.toml', '.sh', '.bash', '.cmd', '.bat', '.ps1',
  '.mbt', '.moon', '.py', '.rb', '.go', '.rs', '.java', '.xml', '.conf', '.ini', '.cfg',
]);
const TEXT_BASENAMES = new Set([
  'install-age.manifest', 'pre-commit', 'pre-push', 'commit-msg', 'prepare-commit-msg',
  'Makefile', 'Dockerfile', 'Jenkinsfile', 'LICENSE', 'NOTICE', 'README', 'AGENTS',
]);
const SKIP_DIRS = new Set([
  '.git', 'node_modules', '_tmp', '_build', '.mooncakes', 'target', 'dist', '.next',
  'coverage', '.cache', '.venv', 'venv', '__pycache__', '.idea', '.vscode', '.bare',
]);

const toPosix = (p) => p.split(path.sep).join('/');
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

export function rewriteManualRefs(text) {
  return text
    .replaceAll('docs/manuals', 'docs/handbook')
    .replaceAll('--to-manuals', '--to-handbook')
    .replace(/(?<=[\s`(\['"\/])manuals\//g, 'handbook/');
}

function walkFiles(root, relDir = '', out = []) {
  const abs = relDir ? path.join(root, relDir) : root;
  let entries;
  try { entries = fs.readdirSync(abs, { withFileTypes: true }); } catch { return out; }
  for (const ent of entries) {
    if (ent.isDirectory()) {
      if (SKIP_DIRS.has(ent.name)) continue;
      walkFiles(root, relDir ? posix.join(relDir, ent.name) : ent.name, out);
    } else if (ent.isFile()) {
      out.push(relDir ? posix.join(relDir, ent.name) : ent.name);
    }
  }
  return out;
}

function isTextFile(rel) {
  if (SELF_EXEMPT.has(rel)) return false;
  if (TEXT_BASENAMES.has(posix.basename(rel))) return true;
  return TEXT_EXTENSIONS.has(posix.extname(rel).toLowerCase());
}

function checkCompatible(root) {
  const versionPath = path.join(root, AGE_VERSION_FILE);
  let existing = null;
  if (fs.existsSync(versionPath)) {
    existing = parseAgeVersion(fs.readFileSync(versionPath, 'utf8'));
    const [major, minor] = existing.split('.').map(Number);
    if (major !== 0 || minor > 2) {
      throw new Error(`unsupported AGE_VERSION ${existing}; this migration targets 0.2.x`);
    }
  }
  let origin = null;
  if (fs.existsSync(path.join(root, ORIGIN_FILE))) {
    origin = readOrigin(root); // schema 1 or 2; other schemas / malformed origins throw
  }
  return { existing, origin };
}

export function planMigration(root) {
  const docs = path.join(root, 'docs');
  if (!isDir(docs)) throw new Error('No docs/ directory');
  const hasAge = isFile(path.join(docs, 'age-guides/doc-organization.md'));
  const hasOld = isFile(path.join(docs, 'guides/doc-organization.md'));
  if (!hasAge && hasOld)
    throw new Error(
      'Legacy docs/guides layout: run migrate-guides-layout.mjs first, then migrate-docs-v2.mjs',
    );
  if (!hasAge) throw new Error('Not an AGE docs root (docs/age-guides/doc-organization.md missing)');
  const { existing, origin } = checkCompatible(root);

  const moves = [];
  const conflicts = [];
  const manualsDir = path.join(docs, 'manuals');
  const handbookDir = path.join(docs, 'handbook');
  if (isDir(manualsDir)) {
    if (isFile(handbookDir)) throw new Error('docs/handbook exists as a file');
    for (const rel of walkFiles(root, 'docs/manuals')) {
      const dstRel = rel.replace(/^docs\/manuals\//, 'docs/handbook/');
      if (fs.existsSync(path.join(root, dstRel))) conflicts.push(dstRel);
      moves.push([rel, dstRel]);
    }
  }
  const rewrites = [];
  for (const rel of walkFiles(root)) {
    if (!isTextFile(rel)) continue;
    const before = fs.readFileSync(path.join(root, rel), 'utf8');
    const after = rewriteManualRefs(before);
    if (after !== before) rewrites.push(rel);
  }
  return {
    root,
    moves,
    conflicts,
    rewrites,
    existingVersion: existing,
    originSchema: origin?.schema ?? null,
    originAgeVersion: origin?.ageVersion ?? null,
    versionNeedsWrite: existing !== TARGET_AGE_VERSION,
    originNeedsWrite:
      origin !== null && (origin.schema !== 2 || origin.ageVersion !== TARGET_AGE_VERSION),
  };
}

export function applyMigration(root) {
  const plan = planMigration(root);
  if (plan.conflicts.length)
    throw new Error(`Destination conflicts (nothing written): ${plan.conflicts.join(', ')}`);
  // Rewrite first while paths still exist (links are path-string based), then move.
  for (const rel of plan.rewrites) {
    const file = path.join(root, rel);
    fs.writeFileSync(file, rewriteManualRefs(fs.readFileSync(file, 'utf8')));
  }
  for (const [from, to] of plan.moves) {
    const dst = path.join(root, to);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.renameSync(path.join(root, from), dst);
  }
  if (plan.moves.length) {
    const manualsDir = path.join(root, 'docs/manuals');
    const left = fs.existsSync(manualsDir) ? walkFiles(root, 'docs/manuals') : [];
    if (left.length) throw new Error(`docs/manuals not empty after move: ${left.join(', ')}`);
    fs.rmSync(manualsDir, { recursive: true, force: true });
  }
  if (plan.versionNeedsWrite || plan.originNeedsWrite || fs.existsSync(path.join(root, ORIGIN_FILE))) {
    fs.writeFileSync(path.join(root, AGE_VERSION_FILE), TARGET_AGE_VERSION + '\n');
  }
  const originPath = path.join(root, ORIGIN_FILE);
  if (fs.existsSync(originPath)) {
    const origin = JSON.parse(fs.readFileSync(originPath, 'utf8'));
    const next = { ...origin, schema: 2, ageVersion: TARGET_AGE_VERSION };
    const ordered = {
      schema: next.schema,
      ageVersion: next.ageVersion,
      sourceHash: next.sourceHash,
      options: next.options,
      files: next.files,
      ...Object.fromEntries(Object.entries(next).filter(([k]) => !['schema', 'ageVersion', 'sourceHash', 'options', 'files'].includes(k))),
    };
    fs.writeFileSync(originPath, JSON.stringify(ordered, null, 2) + '\n');
  }
  return plan;
}

function parseArgs(argv) {
  const args = { roots: [], apply: false, check: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--apply') args.apply = true;
    else if (a === '--check') args.check = true;
    else if (a === '--root') {
      const v = argv[++i];
      if (!v) throw new Error('--root requires a directory');
      args.roots.push(v);
    } else if (a.startsWith('--root=')) args.roots.push(a.slice('--root='.length));
    else throw new Error(`Unknown option: ${a}`);
  }
  if (!args.roots.length) args.roots.push('.');
  if (args.apply && args.check) throw new Error('--apply and --check are exclusive');
  return args;
}

export function summarize(plan) {
  return {
    root: plan.root,
    moves: plan.moves.length,
    rewrites: plan.rewrites.length,
    conflicts: plan.conflicts,
    versionNeedsWrite: plan.versionNeedsWrite,
    originNeedsWrite: plan.originNeedsWrite,
  };
}

function main() {
  try {
    const args = parseArgs(process.argv.slice(2));
    let pending = false;
    for (const raw of args.roots) {
      const root = path.resolve(raw);
      const plan = planMigration(root);
      if (args.apply) applyMigration(root);
      const summary = summarize(plan);
      console.log(JSON.stringify(summary));
      if (plan.conflicts.length) process.exitCode = 1;
      if (args.check) {
        const need =
          plan.moves.length ||
          plan.rewrites.length ||
          plan.conflicts.length ||
          plan.versionNeedsWrite ||
          plan.originNeedsWrite;
        if (need) pending = true;
      }
    }
    if (args.check && pending) process.exitCode = 1;
  } catch (error) {
    console.error(`ERROR: ${error.message}`);
    process.exitCode = 2;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
