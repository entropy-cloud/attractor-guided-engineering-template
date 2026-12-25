#!/usr/bin/env node
// check-doc-ssot.mjs — warn-only duplicate-surface scanner (A6 eval variant).
// Reports potential same-fact-two-surfaces conflicts as a summary. Warn
// posture: never blocks (exit 0); consumers promote to enforce only for files
// they touched (see docs/context/source-of-truth-and-precedence.md).

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] || process.cwd();
const docDirs = [
  'docs/context',
  'docs/age-guides',
  'docs/design',
  'docs/architecture',
  'docs/requirements',
];

const TITLE_RE = /^#\s+(.+)/gm;
const docs = [];
for (const dir of docDirs) {
  const full = join(root, dir);
  let entries;
  try {
    entries = readdirSync(full, { withFileTypes: true });
  } catch {
    continue;
  }
  for (const e of entries) {
    if (e.isDirectory()) continue;
    const p = join(full, e.name);
    if (!statSync(p).isFile() || !e.name.endsWith('.md')) continue;
    const text = readFileSync(p, 'utf8');
    const titles = [...text.matchAll(TITLE_RE)].map((m) => m[1].trim().toLowerCase());
    docs.push({ path: `${dir}/${e.name}`, titles });
  }
}

const byTitle = new Map();
for (const d of docs) {
  for (const t of d.titles) {
    if (!byTitle.has(t)) byTitle.set(t, []);
    byTitle.get(t).push(d.path);
  }
}

const warns = [];
for (const [title, paths] of byTitle) {
  if (paths.length > 1) warns.push(`duplicate top topic "${title}" in: ${paths.join(', ')}`);
}

console.log(`[check-doc-ssot] scanned ${docs.length} docs; ${warns.length} potential conflict(s)`);
for (const w of warns) console.log(`[ssot-warn] ${w}`);
console.log('[check-doc-ssot] warn posture: report only, exit 0');
