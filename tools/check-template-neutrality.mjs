#!/usr/bin/env node
// Template neutrality gate: shipped scaffold content must not carry provenance
// from any consumer/source project. The template serves many downstream repos;
// a single project name in an installed file teaches every other consumer the
// wrong project identity (and fill-flagged files would even overwrite real
// project docs). Internal records (docs/logs, docs/analysis, docs/audits) are
// exempt: they are this repo's own memory, never installed. The retired
// mission-driver engine subtree (tools/mission-driver/) is this repo's own
// product heritage, not shipped scaffold, and is exempt too.
//
// Usage: node tools/check-template-neutrality.mjs [repo-root]
//   (root defaults to AGE_REPO_ROOT, else the repo containing this tool)
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cliArg = process.argv[2];
if (cliArg !== undefined && cliArg.startsWith('-')) {
  console.error(
    `check-template-neutrality: unknown option ${cliArg}\n` +
      'usage: node tools/check-template-neutrality.mjs [repo-root]\n' +
      '       (root defaults to AGE_REPO_ROOT, else the repo containing this tool)',
  );
  process.exit(2);
}
const root = cliArg
  ? resolve(cliArg)
  : resolve(process.env.AGE_REPO_ROOT ?? dirname(dirname(fileURLToPath(import.meta.url))));

// Closed set of known source/consumer project identifiers. Extend when a new
// family member appears; hits fail the gate so the extension is forced through
// this list, never silently tolerated.
const FORBIDDEN = [
  /\bcoblab[\w-]*/i,
  /\bnop-(?:app|chaos|entropy|erp|ib)\b/i,
  /\brpg\b/i,
  /\brm\d+-[a-z]/,
];

// Scanned surface: the install manifest's source files (what actually lands in
// consumers), plus the template/ tree as a safety net for manifest drift.
function manifestSources() {
  const manifestPath = join(root, 'install-age.manifest');
  if (!existsSync(manifestPath)) return [];
  return readFileSync(manifestPath, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim() && !line.startsWith('#'))
    .map((line) => line.split(' ::')[0].split(' > ')[0].trim());
}

const files = new Set(manifestSources());
(function collect(rel) {
  const full = join(root, rel);
  if (!existsSync(full)) return;
  for (const entry of readdirSync(full)) {
    const child = `${rel}/${entry}`;
    if (statSync(join(root, child)).isDirectory()) collect(child);
    else files.add(child);
  }
})('template');
// Eval fixtures under template/docs/testing carry synthetic project names by
// design (they exercise the fill/plan machinery with fake identities).
for (const rel of [...files]) {
  if (rel.startsWith('template/docs/testing/')) files.delete(rel);
}

const violations = [];
for (const rel of [...files].sort()) {
  let text;
  try {
    text = readFileSync(join(root, rel), 'utf8');
  } catch {
    continue; // manifest entry not present in this checkout; installer handles that
  }
  text.split(/\r?\n/).forEach((line, i) => {
    for (const pattern of FORBIDDEN) {
      if (pattern.test(line)) {
        violations.push(`${rel}:${i + 1} [${pattern}] ${line.trim().slice(0, 120)}`);
        break;
      }
    }
  });
}

if (violations.length) {
  console.error(`check-template-neutrality: ${violations.length} finding(s)`);
  for (const v of violations) console.error(`  ${v}`);
  process.exit(1);
}
console.log(
  `check-template-neutrality: ${files.size} shipped files scanned; no source-project identifiers`,
);
