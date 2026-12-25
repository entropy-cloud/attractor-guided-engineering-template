import { access, readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const home = fileURLToPath(new URL('../', import.meta.url));
const ENGINE_ROOT = 'tools/mission-driver';
export const DOC_ROOTS = [
  'docs/architecture',
  'docs/design',
  'docs/references',
  'docs/context',
  'docs/age-guides',
  'docs/skills',
  'docs/requirements',
  '.agents/skills',
];
export const DOC_FILES = ['AGENTS.md', 'docs/index.md'];
// Retired-baseline docs: these documents describe checkouts that are not part
// of this template repo — the retired mission-driver engine baseline (see
// docs/design/age-autonomy/06-engine-retirement-checklist.md), the external
// nop-age plugin / DSH-host repositories, or as-designed bundles that were
// never vendored here. References in these docs get one extra resolution root
// (ENGINE_ROOT) and, when they still cannot be resolved in-repo, are counted
// as `retired` skips instead of failures. References that DO resolve (in the
// repo or under ENGINE_ROOT) are still verified normally, and every other
// doc keeps full strict checking — a broken first-party reference outside
// this list still fails the check.
export const RETIRED_BASELINE_DOCS = {
  'docs/architecture/dsh-plugin-packaging.md':
    'describes the external nop-age plugin checkout layout (src/, scripts/, test/, packages/ of the DSH plugin repo), not this template',
  'docs/architecture/module-boundaries.md':
    'mixed engine/external-checkout baseline for the retired mission-driver engine',
  'docs/architecture/system-baseline.md':
    'retired engine system baseline; remaining unresolvable refs point at external DSH host checkout',
  'docs/architecture/template-vs-realproject-boundary.md':
    'references source-checkout-only files (template/ overlay) absent from this template repo',
  'docs/context/codebase-map.md':
    'maps engine + external DSH plugin checkouts alongside this template',
  'docs/context/project-context.md':
    'context snapshot references retired-engine and external DSH internals',
  'docs/design/age-autonomy/02-rule-law.md': 'retired engine rule-law internals',
  'docs/design/age-autonomy/03-supervisor.md':
    'retired engine supervisor internals (external-plugin variant paths)',
  'docs/design/age-autonomy/06-engine-retirement-checklist.md':
    'historical retirement checklist pointing into the retired engine checkout',
  'docs/design/dsh-plugin-integration.md':
    'as-designed DSH plugin integration doc for the external plugin repo',
  'docs/design/dsh-routing-with-failover.md':
    'references external nop-age plugin frontend files (RunList.vue etc.)',
  'docs/design/multi-plugin-dsh-architecture.md':
    'as-designed multi-plugin architecture for the external plugin repo',
  'docs/references/dsh-internals-guide.md':
    'line refs into the external DSH host checkout (packages/core/... etc.), not vendored here',
  'docs/references/dsh-plugin-development-guide.md':
    'references the external nop-age plugin checkout',
  'docs/requirements/mission-driver-convergence-and-cost-optimization.md':
    'historical requirements doc for the retired engine',
  'docs/skills/common/design-doc-audit-prompt.md':
    'generic audit prompt example paths (not this repo)',
};
const retiredReason = (file) => RETIRED_BASELINE_DOCS[file];
const lineRefPattern =
  /\b([A-Za-z0-9_./-]+\.(?:js|mjs|cjs|ts|tsx|jsx|json|md|vue|py|java|go|rs|sh|css|scss|html|yml|yaml)):(\d+)(?:-\d+)?\b/g;

// Kept as a pure export for the engine's existing regression tests.
export function findLineRefs(content) {
  const seen = new Set();
  return [...content.matchAll(lineRefPattern)]
    .filter((m) => !seen.has(m[0]) && seen.add(m[0]))
    .map((m) => ({ line: content.slice(0, m.index).split('\n').length, ref: m[0] }));
}

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch (e) {
    if (e.code === 'ENOENT') return false;
    throw e;
  }
}

async function collect(root, target, optional = false) {
  const abs = path.join(root, target);
  let info;
  try {
    info = await stat(abs);
  } catch (e) {
    if (optional && e.code === 'ENOENT') return [];
    throw e;
  }
  if (info.isFile()) return target.endsWith('.md') ? [target] : [];
  const out = [];
  for (const entry of await readdir(abs, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    out.push(...(await collect(root, `${target}/${entry.name}`)));
  }
  return out;
}

export function classifyReference(target) {
  if (/^(?:https?:|mailto:|ftp:|external:)/i.test(target)) return 'external';
  if (/^example:/.test(target) || /[{}<>*]|\b(?:YYYY|HHmm|NNN)\b/.test(target)) return 'example';
  if (/^(?:source:|template\/)/.test(target)) return 'source';
  if (/^(?:\$MISSION_DRIVER_HOME\/|engine:)/.test(target)) return 'engine';
  return 'local';
}

export async function checkReferences(root, options = {}) {
  root = path.resolve(root);
  const files = new Set(options.files ?? DOC_FILES);
  const roots = options.roots ?? DOC_ROOTS;
  for (const target of roots) for (const file of await collect(root, target, true)) files.add(file);
  // Source checkouts also scan the consumer overlay, in its own virtual root.
  if (!options.files && !options.roots && (await exists(path.join(root, 'template/AGENTS.md')))) {
    files.add('template/AGENTS.md');
    files.add('template/docs/index.md');
    for (const target of DOC_ROOTS)
      for (const file of await collect(root, `template/${target}`, true)) files.add(file);
  }
  if (!files.size) throw Error('No active docs: zero reference coverage');
  const failures = [],
    classified = {
      local: 0,
      external: 0,
      example: 0,
      source: 0,
      engine: 0,
      'optional-engine': 0,
      'optional-source': 0,
      'engine-fallback': 0,
      'line-ref-verified': 0,
      retired: 0,
    };
  // Index of ENGINE_ROOT files for fallback resolution (built once per run).
  const engineFiles = new Set();
  if (await exists(path.join(root, ENGINE_ROOT))) {
    async function walk(dir) {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git')
          continue;
        const child = path.join(dir, entry.name);
        if (entry.isDirectory()) await walk(child);
        else engineFiles.add(path.relative(root, child));
      }
    }
    await walk(path.join(root, ENGINE_ROOT));
  }
  async function resolveUnderEngineRoot(relativeTarget) {
    if (!engineFiles.size) return null;
    const bare = relativeTarget.replace(/^\.\//, '');
    const hit = [...engineFiles].find((f) => f === bare || f.endsWith(`/${bare}`));
    return hit || null;
  }
  for (const file of [...files].sort()) {
    const text = await readFile(path.join(root, file), 'utf8');
    const lines = text.split(/\r?\n/);
    const retired = Boolean(retiredReason(file));
    let fence = null,
      exampleFence = false;
    for (const [index, line] of lines.entries()) {
      const mark = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
      if (mark) {
        if (!fence) {
          fence = mark[1];
          exampleFence = /\bexample\b/.test(mark[2]);
        } else if (mark[1][0] === fence[0] && mark[1].length >= fence.length) {
          fence = null;
          exampleFence = false;
        }
        continue;
      }
      const annotation = exampleFence
        ? 'example'
        : /<!-- doc-ref: (example|external) reason="[^"\r\n]+" -->/.exec(line)?.[1];
      if (!options.allowLineRefs && !annotation) {
        for (const hit of findLineRefs(line)) {
          // Line refs to files that exist in this repo (repo root or the
          // engine root) are verified: the end line must exist. Line refs
          // into external checkouts fail unless the doc is a registered
          // retired-baseline doc, in which case they are counted as skips.
          const m = /^(.*):(\d+)(?:-(\d+))?$/.exec(hit.ref);
          const rel = m ? m[1] : hit.ref;
          const endLine = m ? Number(m[2] ?? m[1]) : 0;
          let resolved = (await exists(path.resolve(root, rel)))
            ? rel
            : await resolveUnderEngineRoot(rel);
          if (resolved) {
            const total = (await readFile(path.join(root, resolved), 'utf8')).split(/\r?\n/).length;
            if (endLine <= total) {
              classified['line-ref-verified']++;
              continue;
            }
            failures.push(
              `${file}:${index + 1} [line-ref-out-of-range] ${hit.ref} (resolved: ${resolved}, ${total} lines)`,
            );
            continue;
          }
          if (retired) {
            classified.retired++;
            continue;
          }
          failures.push(`${file}:${index + 1} [line-ref] ${hit.ref}`);
        }
      }
      const refs = [...line.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)].map((m) => ({
        target: m[1].trim(),
        link: true,
      }));
      for (const m of line.matchAll(/`([^`\r\n]+)`/g)) {
        const target = m[1];
        if (
          /^(?:[\w.-]+\/|\.agents\/|\.githooks\/|\.github\/|\$MISSION_DRIVER_HOME\/|engine:|external:|example:|source:)/.test(
            target,
          ) ||
          target === 'AGENTS.md'
        ) {
          if (
            /\.(?:md|mjs|js|ts|json|ya?ml|sh|vue|html|txt|cmd)(?:#.*)?$/i.test(target) ||
            /[{}<>*]/.test(target)
          )
            refs.push({ target, link: false });
        }
      }
      for (const ref of refs) {
        let target = ref.target.split('#')[0];
        if (!target) continue;
        const kind = (!ref.link && annotation) || classifyReference(target);
        classified[kind]++;
        if (kind === 'external' || kind === 'example') continue;
        if (kind === 'source') {
          if (!(await exists(path.join(root, 'install-age.manifest')))) {
            classified['optional-source']++;
            continue;
          }
          target = target.replace(/^source:/, '');
        }
        if (kind === 'engine')
          target = target.replace(/^(?:\$MISSION_DRIVER_HOME\/|engine:)/, 'tools/mission-driver/');
        if (
          /^(?:tools\/mission-driver(?:\/|\.sh$)|missions\/(?:base|demo|onboarding)\.json$)/.test(
            target,
          ) &&
          !(await exists(path.join(root, 'tools/mission-driver')))
        ) {
          classified['optional-engine']++;
          continue;
        }
        const rootRelative =
          kind === 'source' ||
          target === 'AGENTS.md' ||
          /^(?:docs|tools|template|src|lib|tests|packages|apps|plugin|missions|\.agents|\.github|\.githooks)\//.test(
            target,
          );
        const relative = target.startsWith('/')
          ? target.slice(1)
          : rootRelative
            ? target
            : path.join(path.dirname(file), target);
        const candidates = [relative];
        if (file.startsWith('template/') && rootRelative)
          candidates.unshift(`template/${relative}`);
        const found = (
          await Promise.all(candidates.map((p) => exists(path.resolve(root, p))))
        ).some(Boolean);
        // Unresolved targets that describe engine-checkout layout get one
        // fallback resolution against the engine root (tools/mission-driver).
        // First-party prefixes (docs/, tools/, template/, ...) resolve only
        // against the repo root so a genuinely broken first-party reference
        // can never be masked by an unrelated engine file with the same name.
        const firstPartyPrefix = /^(?:docs|tools|template|\.agents|\.github|\.githooks)\//.test(
          target,
        );
        if (!found && !target.startsWith('/') && !firstPartyPrefix) {
          const engineHit = await resolveUnderEngineRoot(target);
          if (engineHit) {
            classified['engine-fallback']++;
            continue;
          }
        }
        if (!found) {
          if (retired) {
            classified.retired++;
            continue;
          }
          failures.push(`${file}:${index + 1} [${ref.link ? 'link' : kind}] ${ref.target}`);
        }
      }
    }
  }
  return { files: files.size, failures, classified };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // This tool is configured by environment variables only. An unknown flag used
  // to be ignored silently, so `--bogus` would run a full default scan and the
  // caller could mistake the output for a targeted check. Reject it instead.
  const unknown = process.argv.slice(2).filter((arg) => arg.startsWith('-'));
  if (unknown.length > 0) {
    console.error(
      `[check-doc-references] unknown option ${unknown.join(' ')}\n` +
        'usage: node tools/check-doc-references.mjs   (no options; configure via ' +
        'AGE_REPO_ROOT / AGE_ACTIVE_DOC_ROOTS / AGE_ACTIVE_DOC_FILES / AGE_ALLOW_LINE_REFS)',
    );
    process.exit(2);
  }
  const split = (value) =>
    value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  const options = { allowLineRefs: /^(1|true)$/.test(process.env.AGE_ALLOW_LINE_REFS || '') };
  if (process.env.AGE_ACTIVE_DOC_ROOTS) options.roots = split(process.env.AGE_ACTIVE_DOC_ROOTS);
  if (process.env.AGE_ACTIVE_DOC_FILES) options.files = split(process.env.AGE_ACTIVE_DOC_FILES);
  // Fail-closed repo scan: with the default DOC_ROOTS and outside the overlay
  // shape, a missing doc root is an error, not a silent skip — a silent skip
  // yields a smaller scan that still prints a clean-looking total. Explicit
  // narrowing (AGE_ACTIVE_DOC_ROOTS) is the only sanctioned exemption. Library
  // callers building synthetic trees pass their own options and are not gated.
  if (
    !options.roots &&
    !options.files &&
    !(await exists(path.join(process.env.AGE_REPO_ROOT || home, 'template/AGENTS.md')))
  ) {
    for (const target of DOC_ROOTS) {
      if (!(await exists(path.join(process.env.AGE_REPO_ROOT || home, target)))) {
        console.error(`[check-doc-references] missing doc root: ${target}`);
        process.exit(1);
      }
    }
  }
  checkReferences(process.env.AGE_REPO_ROOT || home, options)
    .then((result) => {
      console.log(
        `[check-doc-references] ${result.files} active docs; classifications ${JSON.stringify(result.classified)}`,
      );
      for (const failure of result.failures) console.error(failure);
      if (result.failures.length) process.exitCode = 1;
    })
    .catch((e) => {
      console.error('[check-doc-references]', e.message);
      process.exitCode = 1;
    });
}
