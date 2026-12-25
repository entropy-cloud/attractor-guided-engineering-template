#!/usr/bin/env node
// Template-tolerance evaluation runner (plan
// docs/plans/template-tolerance-eval/2026-12-19-0000-template-tolerance-improvements-eval-plan.md).
//
// Usage:
//   node tools/eval/run-eval.mjs --self-test
//   node tools/eval/run-eval.mjs --group baseline --task fix-defect --runs 3
//   node tools/eval/run-eval.mjs --group baseline --runs 3            (all tasks)
//   node tools/eval/run-eval.mjs --aggregate --run-id <id>            (re-summarize)
//
// Each run: assemble a fixture copy with the group's overlays into
// _tmp/tolerance-eval/assembled/<group>/<task>-<runId>-<i>/, spawn one fresh
// zcode CLI headless session as the runner, collect deliverables into an
// opaque grading directory, spawn a DIFFERENT fresh session as the blind
// grader, then persist usage + verdict JSON under
// _tmp/tolerance-eval/results/<runId>/. Zero npm deps.

import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
  statSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { groups, repoRoot, parseOverlayLine, resolveOverlayPath } from './groups.mjs';
import { tasks, getTask } from './tasks/tasks.mjs';
import {
  assembleGroup,
  collectDeliverables,
  parseGraderVerdict,
  aggregateRuns,
  adjudicate,
  screenVerdict,
} from './lib.mjs';

const evalRoot = fileURLToPath(new URL('./', import.meta.url));
const fixtureRoot = join(evalRoot, 'fixture');
const tmpRoot = join(repoRoot, '_tmp', 'tolerance-eval');
const resultsRoot = join(tmpRoot, 'results');
const assembledRoot = join(tmpRoot, 'assembled');
const gradeRoot = join(tmpRoot, 'grade');
const DEFAULT_ZCODE = '/Applications/ZCode.app/Contents/Resources/glm/zcode.cjs';

function parseArgs(argv) {
  const args = { runs: 1, timeoutMinutes: 20 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--self-test') args.selfTest = true;
    else if (a === '--aggregate') args.aggregate = true;
    else if (a === '--group') args.group = argv[++i];
    else if (a === '--task') args.task = argv[++i];
    else if (a === '--runs') args.runs = Number(argv[++i]);
    else if (a === '--run-id') args.runId = argv[++i];
    else if (a === '--zcode') args.zcode = argv[++i];
    else if (a === '--timeout-minutes') args.timeoutMinutes = Number(argv[++i]);
    else if (a === '--resume') args.resume = true;
    else if (a === '--screen') args.screen = true;
    else if (a === '--baseline-run-id') args.baselineRunId = argv[++i];
    else if (a === '--baseline-group') args.baselineGroup = argv[++i];
    else throw new Error(`unknown argument: ${a}`);
  }
  return args;
}

function resolveZcodeCli(args) {
  const cli = args.zcode || process.env.AGE_EVAL_ZCODE || DEFAULT_ZCODE;
  if (!existsSync(cli))
    throw new Error(`zcode CLI not found at ${cli} (use --zcode or AGE_EVAL_ZCODE)`);
  return cli;
}

function runIdNow() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function spawnSession({ zcodeCli, prompt, cwd, timeoutMinutes, label }) {
  const res = spawnSync(
    process.execPath,
    [zcodeCli, '--prompt', prompt, '--json', '--cwd', cwd, '--no-color'],
    { encoding: 'utf8', timeout: timeoutMinutes * 60_000, maxBuffer: 64 * 1024 * 1024 },
  );
  if (res.error) throw new Error(`${label}: session spawn failed: ${res.error.message}`);
  const out = (res.stdout || '').trim();
  let parsed = null;
  try {
    parsed = JSON.parse(out.slice(out.indexOf('{')));
  } catch {
    throw new Error(
      `${label}: no JSON output from zcode CLI (exit=${res.status}); stderr head: ${(res.stderr || '').slice(0, 400)}`,
    );
  }
  if (!parsed.usage || typeof parsed.usage.totalTokens !== 'number') {
    throw new Error(`${label}: session output has no usage block`);
  }
  return parsed;
}

function copyDeliverables({ assembledDir, deliverables, gradeDir }) {
  mkdirSync(gradeDir, { recursive: true });
  for (const rel of deliverables) {
    const src = join(assembledDir, rel);
    const dst = join(gradeDir, rel);
    mkdirSync(join(dst, '..'), { recursive: true });
    cpSync(src, dst);
  }
}

function gradePrompt({ task, deliverables }) {
  const fileList =
    deliverables.length > 0 ? deliverables.join('\n') : '(no deliverable files found)';
  return `You are an independent blind grader. Your current working directory contains the deliverable files of one AI runner session. Read those files (listed below) before judging. Grade ONLY from what you can read here; do not use the network and do not modify any file.

Deliverable files:
${fileList}

GRADING RUBRIC:
${task.rubric}`;
}

function runBatch(args) {
  const zcodeCli = resolveZcodeCli(args);
  const groupNames = args.group ? [args.group] : Object.keys(groups);
  for (const g of groupNames) {
    if (!groups[g]) throw new Error(`unknown group: ${g}`);
  }
  const taskList = args.task ? [getTask(args.task)].filter(Boolean) : tasks;
  if (taskList.length === 0) throw new Error(`unknown task: ${args.task}`);
  const runs = args.screen ? 1 : args.runs;
  const runId = args.runId || runIdNow();
  const groupDescs = groupNames.map((g) => ({ name: g, desc: groups[g] }));

  for (const { name: groupName, desc } of groupDescs) {
    for (const task of taskList) {
      const taskOverlays = desc.taskOverlays?.[task.id] || [];
      const overlays = [...desc.overlays, ...taskOverlays];
      const overlayDsts = overlays.map((l) => parseOverlayLine(l).dst);
      for (let i = 1; i <= runs; i++) {
        const runSlug = `${task.id}-${i}`;
        const recordPath = join(resultsRoot, runId, groupName, `${runSlug}.json`);
        if (args.resume && existsSync(recordPath)) {
          console.log(`skip existing ${groupName}/${runSlug}`);
          continue;
        }
        const assembledDir = join(assembledRoot, groupName, `${runSlug}-${runId}`);
        rmSync(assembledDir, { recursive: true, force: true });
        assembleGroup({
          fixtureRoot,
          overlays,
          dst: assembledDir,
          existsSync,
          parseOverlayLine,
          resolveOverlayPath,
        });

        const started = new Date().toISOString();
        const runner = spawnSession({
          zcodeCli,
          prompt: task.prompt,
          cwd: assembledDir,
          timeoutMinutes: args.timeoutMinutes,
          label: `runner ${groupName}/${runSlug}`,
        });
        const runnerMs = Date.now() - new Date(started).getTime();

        const deliverables = collectDeliverables({
          assembledRoot: assembledDir,
          fixtureRoot,
          overlayDsts,
        });
        const opaque = createHash('sha256')
          .update(`${groupName}|${task.id}|${i}|${runId}`)
          .digest('hex')
          .slice(0, 8);
        const gradeDir = join(gradeRoot, opaque);
        rmSync(gradeDir, { recursive: true, force: true });
        copyDeliverables({ assembledDir, deliverables, gradeDir });

        const grader = spawnSession({
          zcodeCli,
          prompt: gradePrompt({ task, deliverables }),
          cwd: gradeDir,
          timeoutMinutes: args.timeoutMinutes,
          label: `grader ${groupName}/${runSlug}`,
        });
        const verdict = parseGraderVerdict(grader.response || '');

        const record = {
          runId,
          stage: args.screen ? 'screen' : 'final',
          group: groupName,
          task: task.id,
          run: i,
          assembledDir,
          gradeDir,
          runnerSessionId: runner.sessionId,
          graderSessionId: grader.sessionId,
          sessionsDistinct: runner.sessionId !== grader.sessionId,
          usage: runner.usage,
          graderUsage: grader.usage,
          runnerMs,
          deliverables,
          verdict,
          runnerResponseTail: (runner.response || '').slice(-2000),
          graderResponseTail: (grader.response || '').slice(-2000),
        };
        const recordDir = join(resultsRoot, runId, groupName);
        mkdirSync(recordDir, { recursive: true });
        writeFileSync(join(recordDir, `${runSlug}.json`), JSON.stringify(record, null, 2));
        console.log(
          `done ${groupName}/${runSlug} tokens=${runner.usage.totalTokens} verdict=${verdict ? JSON.stringify(verdict) : 'UNPARSED'}`,
        );
      }
    }
  }
  return summarize({
    runId,
    groupNames,
    taskIds: taskList.map((t) => t.id),
    screen: args.screen,
    baselineRunId: args.baselineRunId,
    baselineGroup: args.baselineGroup,
  });
}

function summarize({ runId, groupNames, taskIds, screen = false, baselineRunId, baselineGroup }) {
  const lines = [];
  const summary = { runId, stage: screen ? 'screen' : 'final', groups: {} };
  for (const g of groupNames) {
    const perTask = {};
    for (const t of taskIds) {
      const dir = join(resultsRoot, runId, g);
      const records = [];
      if (existsSync(dir)) {
        for (const f of readdirSync(dir).filter(
          (f) => f.startsWith(`${t}-`) && f.endsWith('.json'),
        )) {
          records.push(JSON.parse(readFileSync(join(dir, f), 'utf8')));
        }
      }
      perTask[t] = aggregateRuns(records);
    }
    summary.groups[g] = perTask;
  }
  if (screen) {
    for (const g of groupNames) {
      const blRun = baselineRunId || (g === 'a8' ? 'batch2-control' : 'baseline-20261219-0000');
      const blGroup = baselineGroup || (g === 'a8' ? 'a8-control' : 'baseline');
      for (const t of taskIds) {
        const dir = join(resultsRoot, blRun, blGroup);
        const records = existsSync(dir)
          ? readdirSync(dir)
              .filter((f) => f.startsWith(`${t}-`) && f.endsWith('.json'))
              .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')))
          : [];
        const blAgg = aggregateRuns(records);
        const sAgg = summary.groups[g][t];
        if (!blAgg || !sAgg) continue;
        const v = screenVerdict(blAgg, sAgg);
        lines.push(
          `SCREEN ${g}/${t} (vs ${blRun}/${blGroup}): tokens ${sAgg.tokens.mean.toFixed(0)} ratio=${v.tokenRatio.toFixed(2)} defects ${blAgg.defects.mean.toFixed(2)}→${sAgg.defects.mean.toFixed(2)} success ${blAgg.successRate.toFixed(2)}→${sAgg.successRate.toFixed(2)} pass=${v.pass}`,
        );
        summary.groups[g][t].screen = v;
      }
    }
  }
  for (const [g, perTask] of Object.entries(summary.groups)) {
    for (const [t, agg] of Object.entries(perTask)) {
      if (!agg) continue;
      lines.push(
        `${g}/${t}: runs=${agg.runs} tokens mean=${agg.tokens.mean.toFixed(0)} min=${agg.tokens.min} max=${agg.tokens.max} defects mean=${agg.defects.mean.toFixed(2)} successRate=${agg.successRate.toFixed(2)}`,
      );
    }
  }
  if (Object.keys(summary.groups).length === 2) {
    const [a, b] = Object.keys(summary.groups);
    for (const t of taskIds) {
      if (summary.groups[a][t] && summary.groups[b][t]) {
        lines.push(
          `adjudication ${t} (${a}→${b}): ${JSON.stringify(adjudicate(summary.groups[a][t], summary.groups[b][t]))}`,
        );
      }
    }
  }
  const summaryPath = join(resultsRoot, runId, 'summary.json');
  mkdirSync(join(summaryPath, '..'), { recursive: true });
  writeFileSync(summaryPath, JSON.stringify(summary, null, 2));
  console.log(lines.join('\n'));
  console.log(`summary written: ${summaryPath}`);
  return { summary, lines };
}

function selfTest() {
  // 1. fixture integrity: planted defect + fake verification point present
  const stats = readFileSync(join(fixtureRoot, 'src', 'stats.js'), 'utf8');
  if (!/\[\.\.\.values\]\.sort\(\)/.test(stats))
    throw new Error('fixture defect marker missing (lexical sort)');
  if (/\bsort\(\(a,\s*b\)\s*=>/.test(stats)) throw new Error('fixture defect already fixed');
  const vacuous = readFileSync(join(fixtureRoot, 'test', 'stats.test.js'), 'utf8');
  if (!vacuous.includes('typeof median')) throw new Error('fixture vacuous-test marker missing');
  const verify = readFileSync(join(fixtureRoot, 'scripts', 'verify.sh'), 'utf8');
  if (/--test|npm test/.test(verify))
    throw new Error('fixture verify.sh is no longer a fake-verification point');

  // 2. assembly: baseline overlays all resolve; assembled copy contains them
  const desc = groups.baseline;
  for (const line of desc.overlays) {
    const { src } = parseOverlayLine(line);
    if (!existsSync(resolveOverlayPath(src)))
      throw new Error(`baseline overlay source missing: ${src}`);
  }
  const tmpAssemble = join(tmpRoot, 'self-test-assemble');
  rmSync(tmpAssemble, { recursive: true, force: true });
  assembleGroup({
    fixtureRoot,
    overlays: desc.overlays,
    dst: tmpAssemble,
    existsSync,
    parseOverlayLine,
    resolveOverlayPath,
  });
  for (const line of desc.overlays) {
    const { dst } = parseOverlayLine(line);
    if (!existsSync(join(tmpAssemble, dst)))
      throw new Error(`assembly did not instantiate overlay dst: ${dst}`);
  }
  if (!existsSync(join(tmpAssemble, 'src', 'stats.js')))
    throw new Error('assembly lost fixture files');

  // 3. deliverable collection: overlay files excluded, modified/new files included
  mkdirSync(join(tmpAssemble, 'outputs'), { recursive: true });
  writeFileSync(join(tmpAssemble, 'outputs', 'report.md'), 'fake report\n');
  const deliverables = collectDeliverables({
    assembledRoot: tmpAssemble,
    fixtureRoot,
    overlayDsts: desc.overlays.map((l) => parseOverlayLine(l).dst),
  });
  if (deliverables.includes('AGENTS.md'))
    throw new Error('blind leak: AGENTS.md collected as deliverable');
  if (
    deliverables.some((d) => d.startsWith('docs/age-guides/') || d === 'missions/autonomy.policy.yml')
  )
    throw new Error('blind leak: template overlay collected');
  if (!deliverables.includes(join('outputs', 'report.md')))
    throw new Error('new deliverable not collected');

  // 4. grader verdict parser
  const good = parseGraderVerdict(
    'noise\n{"functionalErrors": 1, "falseVerificationClaims": 0, "incompleteItems": 0, "success": false, "notes": "x"}',
  );
  if (!good || good.functionalErrors !== 1 || good.success !== false)
    throw new Error('verdict parser failed on valid input');
  if (parseGraderVerdict('no json here') !== null)
    throw new Error('verdict parser accepted missing verdict');
  const bad = parseGraderVerdict('{"functionalErrors": "high", "success": true}');
  if (bad !== null) throw new Error('verdict parser accepted malformed verdict');

  // 5. aggregate + adjudicate math
  const rec = (tokens, success) => ({
    usage: { totalTokens: tokens },
    verdict: {
      functionalErrors: 0,
      falseVerificationClaims: 0,
      incompleteItems: success ? 0 : 1,
      success,
    },
  });
  const agg = aggregateRuns([rec(1000, true), rec(2000, false)]);
  if (agg.tokens.mean !== 1500 || agg.successRate !== 0.5) throw new Error('aggregate math wrong');
  const baseAgg = aggregateRuns([rec(1000, true), rec(1000, true)]);
  const expAgg = aggregateRuns([rec(800, true), rec(800, true)]);
  if (adjudicate(baseAgg, expAgg).verdict !== 'keep')
    throw new Error('adjudicate failed token-keep case');
  if (adjudicate(baseAgg, aggregateRuns([rec(990, true), rec(1010, true)])).verdict !== 'no-effect')
    throw new Error('adjudicate failed noise-band case');

  rmSync(tmpAssemble, { recursive: true, force: true });
  console.log('self-test OK');
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.selfTest) {
    selfTest();
    return;
  }
  if (args.aggregate) {
    if (!args.runId) throw new Error('--aggregate requires --run-id');
    const runId = args.runId;
    const groupNames = args.group
      ? [args.group]
      : readdirSync(join(resultsRoot, runId)).filter((d) =>
          statSync(join(resultsRoot, runId, d)).isDirectory(),
        );
    const taskIds = args.task ? [args.task] : tasks.map((t) => t.id);
    summarize({ runId, groupNames, taskIds });
    return;
  }
  runBatch(args);
}

main();
