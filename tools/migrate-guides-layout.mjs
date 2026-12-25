#!/usr/bin/env node
// migrate-guides-layout.mjs — migrate docs/guides -> docs/age-guides (+ docs/architecture).
//
// Generic, zero-dependency, in-place migration helper for projects that still use
// the pre-split AGE layout where all how-to/format guides lived under docs/guides/.
// Dry-run by default; pass --apply to write. The tool itself is excluded from
// rewriting so it can be kept/copied for other projects.

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

export const DEFAULT_TO_ARCHITECTURE = ['coding-conventions.md'];

// Canonical AGE workflow/record guide filenames (all known install variants).
// Anything under docs/guides/ that is NOT in this set and NOT listed in
// --to-architecture is treated as a project-specific guide and STAYS in
// docs/guides/ (the directory is then kept, not deleted).
export const AGE_GUIDE_FILES = [
  'application-development-workflow.md',
  'audit-execution.md',
  'bug-fix-writing.md',
  'bug-fix-note.md',
  'change-handoff-checklist.md',
  'discussion-writing.md',
  'doc-maintenance-checklist.md',
  'doc-organization.md',
  'input-processing.md',
  'lesson-writing.md',
  'lesson-note.md',
  'log-writing.md',
  'mission-driver-add-on.md',
  'parallel-roadmap-execution.md',
  'plan-authoring-and-execution.md',
  'requirements-synthesis.md',
  'roadmap-authoring.md',
  'roadmap-goal-execution.md',
  'testing-writing.md',
  'testing-note.md',
  'README.md',
];

const TEXT_EXTENSIONS = new Set([
  '.md', '.mdx', '.txt', '.mjs', '.cjs', '.js', '.mts', '.cts', '.ts', '.tsx', '.jsx',
  '.json', '.jsonc', '.yml', '.yaml', '.toml', '.sh', '.bash', '.cmd', '.bat', '.ps1',
  '.mbt', '.moon', '.py', '.rb', '.go', '.rs', '.java', '.xml', '.conf', '.ini', '.cfg',
]);

const SKIP_DIRS = new Set([
  '.git', 'node_modules', '_tmp', '_build', '.mooncakes', 'target', 'dist', '.next',
  'coverage', '.cache', '.venv', 'venv', '__pycache__', '.idea', '.vscode',
]);

// These files document/implement the OLD layout and must not be self-rewritten.
const SELF_EXEMPT = new Set([
  'tools/migrate-guides-layout.mjs',
  'tools/migrate-guides-layout.test.mjs',
]);

const posix = path.posix;

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function isDir(abs) {
  try { return fs.statSync(abs).isDirectory(); } catch { return false; }
}

function isFile(abs) {
  try { return fs.statSync(abs).isFile(); } catch { return false; }
}

function walkFiles(root, relDir = '', out = []) {
  const absDir = relDir ? path.join(root, relDir) : root;
  let entries;
  try { entries = fs.readdirSync(absDir, { withFileTypes: true }); } catch { return out; }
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

const TEXT_BASENAMES = new Set([
  'install-age.manifest', 'pre-commit', 'pre-push', 'commit-msg', 'prepare-commit-msg',
  'Makefile', 'Dockerfile', 'Jenkinsfile', 'LICENSE', 'NOTICE', 'README', 'AGENTS',
]);

function isTextFile(rel) {
  if (SELF_EXEMPT.has(rel)) return false;
  const base = posix.basename(rel);
  if (TEXT_BASENAMES.has(base)) return true;
  return TEXT_EXTENSIONS.has(posix.extname(rel).toLowerCase());
}

function matchesList(inner, names) {
  for (const raw of names) {
    if (inner === raw) return true;
    if (inner.startsWith(raw + '/')) return true; // directory entry moves its subtree
  }
  return false;
}

/**
 * Compute the migration without touching disk.
 * Default mode (src = docs/guides) classifies (first match wins):
 *   - inner matches --to-architecture   -> docs/architecture/<inner>
 *   - inner matches --to-references     -> docs/references/<inner>
 *   - inner in AGE_GUIDE_FILES          -> docs/age-guides/<inner>
 *   - anything else                     -> STAYS (project-specific guide)
 * Split mode (--src <dir> != docs/guides) has NO AGE classification: files are
 * placed only by the explicit csv lists (everything unmatched stays). The source
 * directory itself is kept unless it empties out.
 * README.md is demoted to "stays" when any other file stays (it indexes what remains).
 * List entries may name files or directories (subtree moves with the directory).
 * @param {{root: string, toArchitecture?: string[], toReferences?: string[], toHandbook?: string[], src?: string}} opts
 */
export function planMigration(opts) {
  const root = path.resolve(opts.root || process.cwd());
  const src = toPosix(opts.src || 'docs/guides').replace(/^\.?\//, '');
  const toArch = (opts.toArchitecture || (src === 'docs/guides' ? DEFAULT_TO_ARCHITECTURE : [])).map((s) => toPosix(s).replace(/^\.?\//, ''));
  const toRefs = (opts.toReferences || []).map((s) => toPosix(s).replace(/^\.?\//, ''));
  const toHandbook = (opts.toHandbook || []).map((s) => toPosix(s).replace(/^\.?\//, ''));
  const ageMode = src === 'docs/guides';
  const ageSet = new Set(ageMode ? AGE_GUIDE_FILES : []);
  const guidesAbs = path.join(root, src);
  if (!isDir(guidesAbs)) {
    throw new Error(`${src} not found under ${root}`);
  }
  const guideFiles = walkFiles(root, src).map((f) => toPosix(f));
  if (guideFiles.length === 0) {
    throw new Error(`${src} has no files under ${root}`);
  }

  const moves = new Map(); // old repo-relative -> new repo-relative
  const staying = [];      // old repo-relative kept in place
  const classified = { age: [], architecture: [], references: [], handbook: [], staying: [] };
  const conflicts = [];
  for (const oldRel of guideFiles) {
    const inner = oldRel.slice(src.length + 1);
    let newRel = null;
    let bucket = null;
    if (matchesList(inner, toArch)) { newRel = `docs/architecture/${inner}`; bucket = 'architecture'; }
    else if (matchesList(inner, toRefs)) { newRel = `docs/references/${inner}`; bucket = 'references'; }
    else if (matchesList(inner, toHandbook)) { newRel = `docs/handbook/${inner}`; bucket = 'handbook'; }
    else if (ageSet.has(inner)) { newRel = `docs/age-guides/${inner}`; bucket = 'age'; }
    if (newRel) {
      moves.set(oldRel, newRel);
      classified[bucket].push({ oldRel, newRel });
      if (isFile(path.join(root, newRel))) conflicts.push(`${newRel} already exists`);
    } else {
      staying.push(oldRel);
      classified.staying.push({ oldRel });
    }
  }
  // README indexes whatever remains: if non-README files stay, keep README with them.
  const readmeOld = `${src}/README.md`;
  if (staying.length > 0 && moves.has(readmeOld)) {
    moves.delete(readmeOld);
    staying.push(readmeOld);
    classified.age = classified.age.filter((m) => m.oldRel !== readmeOld);
    classified.staying.push({ oldRel: readmeOld });
  }
  if (conflicts.length > 0) {
    throw new Error(`destination conflicts:\n  - ${conflicts.join('\n  - ')}`);
  }
  const keepingDir = staying.length > 0;

  const textFiles = walkFiles(root).filter(isTextFile);
  const movedOld = [...moves.keys()].sort((a, b) => b.length - a.length);

  const rewriteLinks = (content, currentRel) => {
    const currentNew = moves.get(currentRel) || currentRel;
    return content.replace(/(\]\()([^)\s]+)(\))/g, (whole, pre, target, post) => {
      if (!target || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(target) || target.startsWith('#') || target.startsWith('/')) return whole;
      const m = target.match(/^([^?#]*)(.*)$/);
      const tpath = m[1];
      const suffix = m[2];
      if (!tpath) return whole;
      let decoded = tpath;
      try { decoded = decodeURI(tpath); } catch { /* keep raw */ }
      const oldAbs = posix.normalize(posix.join(posix.dirname(currentRel), decoded));
      let newAbs = moves.get(oldAbs) || null;
      if (!newAbs && keepingDir && (oldAbs === src || oldAbs.startsWith(src + '/'))) {
        newAbs = oldAbs; // target stays; may still need a re-based relative path
      }
      if (!newAbs && !keepingDir && oldAbs === src) newAbs = 'docs/age-guides';
      if (!newAbs) return whole;
      let newRelPath = posix.relative(posix.dirname(currentNew), newAbs);
      if (!newRelPath) newRelPath = '.';
      if (tpath.endsWith('/') && !newRelPath.endsWith('/')) newRelPath += '/';
      if (tpath.startsWith('./') && !newRelPath.startsWith('.') && newRelPath !== '.') newRelPath = './' + newRelPath;
      let encoded = newRelPath;
      if (decoded !== tpath) encoded = newRelPath.split('/').map(encodeURIComponent).join('/');
      return pre + encoded + suffix + post;
    });
  };

  const transform = (oldContent, currentRel) => {
    let content = rewriteLinks(oldContent, currentRel);
    for (const oldRel of movedOld) {
      content = content.split(oldRel).join(moves.get(oldRel));
    }
    if (!keepingDir) {
      const bare = new RegExp('\\b' + src.replace(/\//g, '\\/') + '\\b');
      content = content.replace(bare, 'docs/age-guides');
    }
    // when keepingDir: bare src-dir refs and refs to staying files stay valid — leave untouched.
    return content;
  };

  const changedFiles = [];
  for (const rel of textFiles) {
    const oldAbs = path.join(root, rel);
    let before;
    try { before = fs.readFileSync(oldAbs, 'utf8'); } catch { continue; }
    const after = transform(before, rel);
    const newRel = moves.get(rel) || rel;
    if (after !== before || newRel !== rel) {
      changedFiles.push({ oldRel: rel, newRel, moved: newRel !== rel, changed: after !== before });
    }
  }

  return { root, moves, staying, keepingDir, classified, changedFiles, transform };
}

function assertRootStillValid(summary) {
  // no-op placeholder for callers wanting a stable summary shape
  return summary;
}

/**
 * Apply a previously computed migration. Writes new file contents, moves files,
 * removes the now-empty docs/guides directory.
 */
export function applyMigration(plan) {
  assertRootStillValid(plan);
  // 1) write transformed contents to their destination paths
  for (const item of plan.changedFiles) {
    const src = path.join(plan.root, item.oldRel);
    const dst = path.join(plan.root, item.newRel);
    const content = plan.transform(fs.readFileSync(src, 'utf8'), item.oldRel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    if (item.moved) {
      fs.writeFileSync(dst, content);
      fs.rmSync(src);
    } else if (item.changed) {
      fs.writeFileSync(dst, content);
    }
  }
  // 2) cleanup docs/guides directory tree
  const guidesAbs = path.join(plan.root, 'docs', 'guides');
  const prune = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.isDirectory()) prune(path.join(dir, ent.name));
    }
    try { fs.rmdirSync(dir); } catch { /* non-empty => leave */ }
  };
  if (isDir(guidesAbs)) prune(guidesAbs);
  return plan;
}

/**
 * Find stale references: docs/guides/<known AGE or architecture file> that should
 * have been rewritten, or bare docs/guides when the directory no longer exists.
 * References to project-specific files still living in docs/guides/ are legitimate
 * and NOT flagged.
 */
export function findLegacyReferences(root) {
  const rootAbs = path.resolve(root);
  const names = [...AGE_GUIDE_FILES.filter((n) => n !== 'README.md'), ...DEFAULT_TO_ARCHITECTURE]
    .map((n) => n.replace(/\.md$/, ''))
    .sort((a, b) => b.length - a.length);
  const nameAlt = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const dirGone = !isDir(path.join(rootAbs, 'docs', 'guides'));
  const patterns = [];
  if (nameAlt) patterns.push(new RegExp('docs/guides/(?:' + nameAlt + ')(?:\\.md)?\\b'));
  if (dirGone) patterns.push(/\bdocs\/guides\b/);
  if (patterns.length === 0) return [];
  const hits = [];
  for (const rel of walkFiles(rootAbs)) {
    if (!isTextFile(rel)) continue;
    let text;
    try { text = fs.readFileSync(path.join(rootAbs, rel), 'utf8'); } catch { continue; }
    text.split(/\r?\n/).forEach((line, i) => {
      if (patterns.some((re) => re.test(line))) hits.push(`${rel}:${i + 1}: ${line.trim().slice(0, 200)}`);
    });
  }
  return hits;
}

function parseArgs(argv) {
  const args = { root: process.cwd(), apply: false, check: false, toArchitecture: [...DEFAULT_TO_ARCHITECTURE], toReferences: [], toHandbook: [], src: 'docs/guides' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--apply') args.apply = true;
    else if (a === '--check') args.check = true;
    else if (a === '--help' || a === '-h') args.help = true;
    else if (a === '--root') {
      const v = argv[++i];
      if (!v) throw new Error('--root requires a directory');
      args.root = v;
    } else if (a.startsWith('--root=')) args.root = a.slice('--root='.length);
    else if (a === '--to-architecture') {
      const v = argv[++i];
      if (v === undefined) throw new Error('--to-architecture requires a comma-separated list (or "" for none)');
      args.toArchitecture = v.split(',').map((s) => s.trim()).filter(Boolean);
    } else if (a.startsWith('--to-architecture=')) {
      args.toArchitecture = a.slice('--to-architecture='.length).split(',').map((s) => s.trim()).filter(Boolean);
    } else if (a === '--to-references') {
      const v = argv[++i];
      if (v === undefined) throw new Error('--to-references requires a comma-separated list (or "" for none)');
      args.toReferences = v.split(',').map((s) => s.trim()).filter(Boolean);
    } else if (a.startsWith('--to-references=')) {
      args.toReferences = a.slice('--to-references='.length).split(',').map((s) => s.trim()).filter(Boolean);
    } else if (a === '--to-handbook') {
      const v = argv[++i];
      if (v === undefined) throw new Error('--to-handbook requires a comma-separated list (or "" for none)');
      args.toHandbook = v.split(',').map((s) => s.trim()).filter(Boolean);
    } else if (a.startsWith('--to-handbook=')) {
      args.toHandbook = a.slice('--to-handbook='.length).split(',').map((s) => s.trim()).filter(Boolean);
    } else if (a === '--src') {
      const v = argv[++i];
      if (!v) throw new Error('--src requires a directory (e.g. docs/references)');
      args.src = toPosix(v).replace(/^\.?\//, '');
    } else if (a.startsWith('--src=')) {
      args.src = toPosix(a.slice('--src='.length)).replace(/^\.?\//, '');
    } else {
      throw new Error(`unknown argument: ${a}`);
    }
  }
  return args;
}

function usage() {
  return [
    'Usage: node tools/migrate-guides-layout.mjs [--root <dir>] [--apply] [--check] [--to-architecture <csv>]',
    '',
    '  (default)               dry-run: show moves and files whose references would change',
    '  --apply                 perform the migration on disk',
    '  --check                 only report remaining docs/guides references (exit 1 if any)',
    '  --root <dir>            project root (default: current directory)',
    '  --to-architecture <csv> files from docs/guides that belong in docs/architecture',
    '                          (default: coding-conventions.md; pass "" to move none)',
    '  --to-references <csv>   files/dirs from the source dir that belong in docs/references',
    '                          (external collected reference material); entries may be',
    '                          directory names (subtree moves with them)',
    '  --to-handbook <csv>     files/dirs from the source dir that belong in docs/handbook',
    '                          (project-authored runbooks/tutorials/walkthroughs)',
    '  --src <dir>             source directory to dissolve (default docs/guides). With any',
    '                          --src other than docs/guides the run is a SPLIT: no AGE',
    '                          classification, unmatched files stay, dir kept unless empty',
    '',
    'Every other file under docs/guides moves to docs/age-guides/. Markdown links and',
    'repo-relative docs/guides paths are rewritten in text files (excluded: .git,',
    'node_modules, _tmp, _build, dist, target, ...). This tool and its test are exempt.',
  ].join('\n');
}

function main() {
  let args;
  try { args = parseArgs(process.argv.slice(2)); } catch (err) {
    console.error(`error: ${err.message}`);
    console.error(usage());
    process.exitCode = 1;
    return;
  }
  if (args.help) { console.log(usage()); return; }
  const root = path.resolve(args.root);
  if (args.check) {
    const hits = findLegacyReferences(root);
    if (hits.length === 0) { console.log(`OK: no docs/guides references under ${root}`); return; }
    console.log(`found ${hits.length} legacy docs/guides reference(s):`);
    for (const h of hits.slice(0, 100)) console.log(`  ${h}`);
    process.exitCode = 1;
    return;
  }
  let plan;
  try { plan = planMigration({ root, toArchitecture: args.toArchitecture, toReferences: args.toReferences, toHandbook: args.toHandbook, src: args.src }); }
  catch (err) { console.error(`error: ${err.message}`); process.exitCode = 1; return; }

  console.log(`${args.apply ? 'Migration' : 'Dry-run'} root=${root}`);
  console.log(`moves: ${plan.moves.size} (age-guides=${plan.classified.age.length}, architecture=${plan.classified.architecture.length})`);
  for (const m of [...plan.moves.entries()]) console.log(`  ${m[0]} -> ${m[1]}`);
  console.log(`files to update: ${plan.changedFiles.length}`);
  for (const c of plan.changedFiles) {
    if (c.newRel !== c.oldRel) console.log(`  [move] ${c.oldRel} -> ${c.newRel}`);
    else if (c.changed) console.log(`  [edit] ${c.oldRel}`);
  }
  if (!args.apply) { console.log('dry-run only; re-run with --apply to write.'); return; }

  applyMigration(plan);
  const leftover = findLegacyReferences(root);
  if (leftover.length > 0) {
    console.log(`WARNING: ${leftover.length} docs/guides reference(s) remain (inspect below):`);
    for (const h of leftover.slice(0, 100)) console.log(`  ${h}`);
    process.exitCode = 2;
  } else {
    console.log('applied; no docs/guides references remain.');
  }
}

// Compare realpaths: when invoked through a symlinked prefix (e.g. $HOME/app ->
// /Volumes/data2/app), argv[1] and import.meta.url disagree textually but are
// the same file. Without realpath normalization the CLI silently no-ops.
function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(new URL(import.meta.url).pathname);
  } catch {
    return false;
  }
}
if (isMainModule()) {
  main();
}
