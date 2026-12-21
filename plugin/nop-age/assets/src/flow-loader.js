import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname, basename, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectPlan, missionDefaultVerifyKeys } from './plan-check.mjs';
import { planLedgerState, normalizeLegacyStatus } from './ledger-dualread.mjs';
import { autoRepairFrontmatter } from './ledger-autofix.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const TOOL_ROOT = resolve(__dirname, '..');

// Plan status resolution is dual-read via the shared ledger library
// (ledger-dualread.mjs — frontmatter first, legacy `> Plan Status:` fallback,
// env breaker MISSION_DRIVER_LEDGER). No local status regex lives here anymore
// (age-autonomy M1-WI7, plan 0635-3 Phase 3).
// Canonical plan statuses: draft (initial) → active (post-review, ready to exec).
// Legacy synonyms tolerated for backward compatibility with older plans.
const ACTIVE_STATUSES = [
  'active',
  'planned',
  'in progress',
  'in-progress',
  'inprogress',
  'partially completed',
  'partially-completed',
  'started',
  'executing',
  'in flight',
].map(normalizeLegacyStatus);
const DRAFT_STATUSES = [
  'draft',
  'drafted',
  'proposed',
  'not started',
  'backlog',
  'in draft',
  'in-draft',
].map(normalizeLegacyStatus);
// RETIRED (age-autonomy M2-WI22, plan docs/plans/age-autonomy/2026-08-25-0950-2):
// the legacy external-audit channel — the `> Audit Status:` header scan, its
// mission-level classifier, and the audit-listing expression-registry key —
// is deleted from this module. Open audit state lives in roadmap `## Deep
// Audit Record` dispatch/accepted pairing (M1-WI8 inline lifecycle);
// `docs/audits/` files are prose-only history. The engine's optional-chained
// consumers of the removed key degrade to [] (no open audits) by design.

// ── Pure scanning helpers (return arrays, no side effects) ──

/**
 * Recursively collect all .md files under `dir` (depth-first).
 * Needed because plans/audits are organized into per-author subdirectories
 * (e.g. docs/plans/huang-jiang/*.md) and the old readdirSync-only scan
 * silently missed every nested file.
 */
function _walkMarkdown(dir) {
  const out = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.isDirectory()) {
      out.push(..._walkMarkdown(resolve(dir, e.name)));
    } else if (e.isFile() && e.name.endsWith('.md')) {
      out.push(resolve(dir, e.name));
    }
  }
  return out;
}

function _scanPlansByStatus(plansDir, statuses, defaultVerifyKeys) {
  const results = [];
  if (!existsSync(plansDir)) return results;
  const files = _walkMarkdown(plansDir)
    .filter((f) => !basename(f).startsWith('00-'))
    .sort();
  for (const f of files) {
    const content = readFileSync(f, 'utf8');
    // M2-WI41: defaultVerifyKeys injection (01 §4.1 "verify missing → mission
    // default") — without it a plan omitting `verify` can never derive
    // completed even with full receipts, deadlocking it in activePlans.
    const state = planLedgerState(content, defaultVerifyKeys ? { defaultVerifyKeys } : {});
    if (state.format === 'none') continue;
    // M2-WI42: field-set violations must not stay silent on the engine scan
    // face (deep-audit R1 "silent channel"). Kill silence, not the queue:
    // membership stays status-based (a field typo must not starve a plan out
    // of the execution queue — the mirror image of the silent-exit disease
    // WI42 exists to cure), but every scan warns once per offending file.
    // console.warn is the scan face's only log channel today (no engine logger
    // reaches these expression functions) and is console-injectable for tests.
    if (
      state.format === 'frontmatter' &&
      Array.isArray(state.fieldErrors) &&
      state.fieldErrors.length > 0
    ) {
      console.warn(
        `[flow-loader] plan field validation failed: ${relative(process.cwd(), f)} — ${state.fieldErrors.join('; ')}`,
      );
    }
    // Bug 2026-09-06-research-orm-plans-invisible (nop-app-iot iot-research):
    // a frontmatter block that OPENS but fails SUBSET PARSING (e.g. an unquoted
    // multi-word `work-item:` value) takes the readPlanStatus rejection path —
    // status null, fieldErrors [] — which fell through every check below and
    // vanished from draftPlans()/activePlans() with zero feedback. REVIEW_PLANS
    // and EXEC_PLANS then empty-looped to a false "completed". The M2-WI42
    // warn above covers only the validator face; this closes the parser face
    // of the same silent channel. Membership stays status-based (the file is
    // unqueueable until its syntax is fixed), but the scan now says why.
    if (state.format === 'frontmatter' && state.rejected) {
      console.warn(
        `[flow-loader] plan frontmatter rejected (file is invisible to draft/active queues): ${relative(process.cwd(), f)} — ${state.rejected}`,
      );
    }
    // normalized: frontmatter `status` (or derived "completed") / legacy line
    // value — derived-completed and writable-terminal plans match neither the
    // active nor the draft list, i.e. they are closed (never re-fed to EXECUTE).
    if (statuses.includes(state.normalized)) {
      results.push(f);
    }
  }
  return results;
}

// ── Expression functions (pre-registered, callable from flow expressions) ──

export function createExpressionFunctions(config) {
  const projectRoot = config.projectRoot;
  const mission = config.mission || {};
  // M2-WI41: single shared mission-default verify key set for the whole
  // predicate family (plan-check.mjs missionDefaultVerifyKeys — the closure
  // script check injects the same set; one implementation, no divergence).
  const defaultVerifyKeys = missionDefaultVerifyKeys(mission);

  return {
    activePlans: () =>
      _scanPlansByStatus(
        resolve(projectRoot, mission.plansDir),
        ACTIVE_STATUSES,
        defaultVerifyKeys,
      ),
    draftPlans: () =>
      _scanPlansByStatus(resolve(projectRoot, mission.plansDir), DRAFT_STATUSES, defaultVerifyKeys),
    // (M2-WI22) The legacy audit-listing key is removed here — roadmap Deep
    // Audit Record pairing owns audit-round state; guard suite in
    // test/audit-convergence.test.js.
    // testTargets() reads target-specs.json (written by load-targets step)
    // so a flow can `forEach: "testTargets()"`. Tolerant: missing/unparseable → [].
    testTargets: () => _readTargetSpecs(config.runDir),
  };
}

/**
 * Read `_tmp/<runDir>/target-specs.json` (written by load-targets) into an array
 * of unified-target spec objects. Returns [] when runDir is unset, the file is
 * absent, or parsing fails — never throws.
 * @param {string} runDir absolute engine run directory
 * @returns {object[]}
 */
function _readTargetSpecs(runDir) {
  if (!runDir) return [];
  const specsPath = resolve(runDir, 'target-specs.json');
  if (!existsSync(specsPath)) return [];
  try {
    const data = JSON.parse(readFileSync(specsPath, 'utf8'));
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.targets)) return data.targets;
    return [];
  } catch {
    return [];
  }
}

// ── Script-step functions ──

async function closureScriptCheck(delegates, flowVars) {
  const planFile = flowVars?.get?.('PLAN_FILE') || delegates?.vars?.PLAN_FILE;
  if (!planFile) {
    return {
      marker: 'fail',
      text: 'ERROR: no PLAN_FILE in flowVars — cannot verify specific plan',
    };
  }

  try {
    const projectRoot = delegates?.config?.projectRoot;
    const absPath = existsSync(planFile)
      ? planFile
      : projectRoot
        ? resolve(projectRoot, planFile)
        : planFile;

    // M2-WI41: inject the mission default verify keys (01 §4.1) so the
    // routing judgment below sees the same key set the scan predicates use.
    const defaultVerifyKeys = missionDefaultVerifyKeys(delegates?.config?.mission);
    const result = inspectPlan(absPath, {
      strict: false,
      projectRoot,
      ...(defaultVerifyKeys ? { defaultVerifyKeys } : {}),
    });

    const coreIssues = [];
    if (result.totalUnchecked > 0) {
      coreIssues.push(
        `${result.totalUnchecked} unchecked items remain after EXECUTE (every [ ] must become [x] before closure)`,
      );
    }
    if (result.planStatus === 'completed' && result.details.includes('missing closure evidence')) {
      coreIssues.push('completed plan missing Closure evidence');
    }
    // M2-WI41 receipt-aware routing (bug 2026-08-25-ledger-plan-closure-deadlock
    // D2): a frontmatter-format plan whose counting domain is fully ticked
    // must satisfy the 01 §5.2 completion formula before the flow may
    // complete. Anything missing (## Closure dispatch/accepted receipt,
    // ## Verification pass line) fails here so
    // the flow routes to CLOSURE_AUDIT — the single independent closer and
    // only writer of the Closure receipt (design §11) — instead of silently
    // deadlocking the plan in activePlans.
    // Legacy / format:none plans are untouched (behavior byte-identical).
    if (
      result.format === 'frontmatter' &&
      result.totalUnchecked === 0 &&
      result.derivedCompleted === false
    ) {
      const reasons = result.completionReasons?.length
        ? result.completionReasons
        : ['derive-completed-false'];
      for (const reason of reasons) {
        coreIssues.push(
          `ledger completion formula unmet (all ${result.totalChecked} items checked, 01 §5.2): ${reason}`,
        );
      }
    }

    if (coreIssues.length === 0) {
      if (flowVars?.set) {
        flowVars.set('SCRIPT_CHECK_RESULT', 'PASS');
        flowVars.set('SCRIPT_CHECK_DETAILS', '');
      }
      return {
        marker: 'pass',
        text: `Plan closure check PASSED.\n  file: ${result.file}\n  status: ${result.planStatus}\n  unchecked: ${result.totalUnchecked}`,
      };
    }

    const detailsText = coreIssues.map((i) => `  - ${i}`).join('\n');
    if (flowVars?.set) {
      flowVars.set('SCRIPT_CHECK_RESULT', 'FAIL');
      flowVars.set('SCRIPT_CHECK_DETAILS', coreIssues.join('; '));
    }
    return {
      marker: 'fail',
      text: `Plan closure check FAILED.\n  file: ${result.file}\n  status: ${result.planStatus}\n${detailsText}`,
    };
  } catch (err) {
    return { marker: 'fail', text: `ERROR: ${err.message}` };
  }
}

/**
 * inject-plan-preamble — scan plansDir for .md plans and inject the mission's
 * planPreamble string after each plan's frontmatter block (idempotent: skipped
 * if already present). When a plan has no frontmatter, the preamble is prepended
 * at the top. When planPreamble is unset/empty, the step is a no-op pass.
 */
async function injectPlanPreamble(delegates, flowVars) {
  const config = delegates?.config || {};
  const mission = config.mission || {};
  const projectRoot = config.projectRoot;
  const preambleContent = (mission.planPreamble || '').trim();
  if (!preambleContent) {
    return { marker: 'pass', text: 'no planPreamble configured — skipping' };
  }

  const plansDir = mission.plansDir ? resolve(projectRoot, mission.plansDir) : null;
  if (!plansDir || !existsSync(plansDir)) {
    return { marker: 'pass', text: 'plansDir not found — skipping' };
  }

  const files = readdirSync(plansDir)
    .filter((f) => f.endsWith('.md') && !f.startsWith('00-'))
    .sort();

  let injected = 0;
  let skipped = 0;
  const results = [];

  for (const file of files) {
    const abs = resolve(plansDir, file);
    const content = readFileSync(abs, 'utf8');

    // Idempotent check: if preamble content (first 80 chars) already exists, skip.
    const snippet = preambleContent.slice(0, 80);
    if (content.includes(snippet)) {
      skipped++;
      continue;
    }

    // Find frontmatter boundary: first `---` ... `---` block
    const lines = content.split(/\r?\n/);
    let insertIdx = 0;
    if (lines[0]?.trim() === '---') {
      for (let i = 1; i < lines.length; i++) {
        if (lines[i].trim() === '---') {
          insertIdx = i + 1;
          break;
        }
      }
    }

    // Build injected content: blank line after frontmatter if needed
    const before = lines.slice(0, insertIdx).join('\n');
    const after = lines.slice(insertIdx).join('\n');
    const needsNewline = insertIdx > 0 && after.length > 0 && !after.startsWith('\n');
    const injected_content =
      before + (needsNewline ? '\n\n' : '\n') + preambleContent + '\n\n' + after;

    writeFileSync(abs, injected_content, 'utf8');
    injected++;
    results.push(file);
  }

  const summary = `injected: ${injected}, skipped (already present): ${skipped}, total: ${files.length}`;
  return {
    marker: 'pass',
    text: summary + (results.length ? `\nmodified: ${results.join(', ')}` : ''),
  };
}

const SCRIPT_REGISTRY = {
  'closure-script-check': (delegates, flowVars) => closureScriptCheck(delegates, flowVars),
  'inject-plan-preamble': (delegates, flowVars) => injectPlanPreamble(delegates, flowVars),
  'validate-plans': (delegates, flowVars) => validatePlansLedger(delegates, flowVars),
};

/**
 * validate-plans — hard ledger gate. Scans plansDir and FAILS when any plan's
 * frontmatter is syntactically rejected or violates the field set. This is the
 * structural counterpart to the scan-face warnings: a parse-rejected plan is
 * invisible to draftPlans()/activePlans(), so REVIEW_PLANS/EXEC_PLANS would
 * empty-loop over it forever (bug 2026-09-06-research-orm-plans-invisible).
 * The gate fails LOUD instead, routes back to DRAFT_PLANS, and writes a
 * human/machine-readable report at `_tmp/mission-driver-plan-validation.md`
 * (stable path, gitignored) so the drafting agent can fix the named files.
 * Legacy-format and non-plan markdown files are tolerated (not gated).
 *
 * Mechanical auto-repair (2026-09-21, im-deep-analysis loop): frontmatter
 * rejects that only need lossless quoting are repaired IN PLACE before the
 * problem verdict — a pure quoting reject never blocks the flow or burns a
 * DRAFT_PLANS round-trip again. Semantic residue (status vocabulary, missing
 * Closure structure, unknown keys) is never auto-repaired; it still fails
 * loud with the report.
 */
export async function validatePlansLedger(delegates) {
  const config = delegates?.config || {};
  const mission = config.mission || {};
  const projectRoot = config.projectRoot;
  const plansDir = mission.plansDir ? resolve(projectRoot, mission.plansDir) : null;
  if (!plansDir || !existsSync(plansDir)) {
    return { marker: 'pass', text: 'plansDir not found — skipping' };
  }

  const defaultVerifyKeys = missionDefaultVerifyKeys(mission);
  const stateOpts = defaultVerifyKeys ? { defaultVerifyKeys } : {};
  const problems = [];
  const autoRepairs = [];
  const files = _walkMarkdown(plansDir)
    .filter((f) => !basename(f).startsWith('00-'))
    .sort();
  for (const f of files) {
    const content = readFileSync(f, 'utf8');
    const state = planLedgerState(content, stateOpts);
    const rel = relative(process.cwd(), f);
    if (state.format === 'frontmatter' && state.rejected) {
      const fix = autoRepairFrontmatter(content);
      if (fix.changed) {
        const repaired = planLedgerState(fix.text, stateOpts);
        const residue =
          repaired.rejected ??
          (Array.isArray(repaired.fieldErrors) && repaired.fieldErrors.length > 0
            ? repaired.fieldErrors.join('; ')
            : null);
        if (!residue) {
          writeFileSync(f, fix.text, 'utf8');
          autoRepairs.push(
            `${rel}: ${fix.repairs.length} value(s) quoted (lines ${fix.repairs.map((r) => r.line).join(', ')})`,
          );
          continue;
        }
        problems.push(
          `${rel}: auto-quoting applied on paper but NOT written — semantic residue needs agent/human fix: ${residue}`,
        );
        continue;
      }
      problems.push(`${rel}: frontmatter rejected — ${state.rejected}`);
    } else if (
      state.format === 'frontmatter' &&
      Array.isArray(state.fieldErrors) &&
      state.fieldErrors.length > 0
    ) {
      problems.push(`${rel}: ${state.fieldErrors.join('; ')}`);
    }
  }

  const repairedNote =
    autoRepairs.length > 0
      ? `auto-repaired ${autoRepairs.length} mechanically-broken ledger(s) in place:\n${autoRepairs.map((r) => `  - ${r}`).join('\n')}\n`
      : '';
  if (problems.length === 0) {
    return {
      marker: 'pass',
      text: `all ${files.length} plan ledger(s) parse cleanly${autoRepairs.length > 0 ? ` (${autoRepairs.length} auto-repaired in place)` : ''}`,
    };
  }

  const report = [
    '# Plan validation report',
    '',
    'These plan files have malformed ledger frontmatter and are INVISIBLE to',
    'draftPlans()/activePlans() — the engine cannot review or execute them.',
    'Fix each file (quote multi-word values, keep the flat field subset),',
    'then re-enter the flow:',
    '',
    ...problems.map((p) => `- ${p}`),
    '',
    repairedNote,
  ].join('\n');
  try {
    const reportDir = resolve(projectRoot, '_tmp');
    mkdirSync(reportDir, { recursive: true });
    writeFileSync(resolve(reportDir, 'mission-driver-plan-validation.md'), report, 'utf8');
  } catch {
    // report write is best-effort; the fail marker + text carry the findings
  }
  console.warn(
    `[flow-loader] validate-plans: ${autoRepairs.length} auto-repaired, ${problems.length} malformed plan ledger(s) — report at _tmp/mission-driver-plan-validation.md`,
  );
  return {
    marker: 'fail',
    text:
      `${problems.length} malformed plan ledger(s) — see _tmp/mission-driver-plan-validation.md:\n` +
      problems.map((p) => `  - ${p}`).join('\n') +
      (autoRepairs.length > 0
        ? `\n${autoRepairs.length} ledger(s) were auto-repaired in place (see report).`
        : ''),
  };
}

const TOOL_PROMPTS_DIR = resolve(TOOL_ROOT, 'prompts');

function loadPrompt(promptPath, projectDirs = []) {
  // promptPath is relative to TOOL_ROOT (e.g. "prompts/health-check.md"), but
  // projectDirs are already prompt directories — strip the leading "prompts/"
  // so resolve produces "missions/prompts/health-check.md" instead of the
  // double-nested "missions/prompts/prompts/health-check.md".
  const relativePath = promptPath.replace(/^prompts[\\/]/, '');
  for (const dir of projectDirs) {
    const projectPath = resolve(dir, relativePath);
    if (existsSync(projectPath)) return readFileSync(projectPath, 'utf8');
  }
  return readFileSync(resolve(TOOL_ROOT, promptPath), 'utf8');
}

function resolveStepPrompts(steps, projectDirs = []) {
  for (const step of Object.values(steps)) {
    if (step.promptPath) {
      step.prompt = loadPrompt(step.promptPath, projectDirs);
    }
    if (step.steps) {
      resolveStepPrompts(step.steps, projectDirs);
    }
  }
}

function resolveStepScripts(steps) {
  for (const [name, step] of Object.entries(steps)) {
    if (step.type === 'script' && step.scriptId) {
      const impl = SCRIPT_REGISTRY[step.scriptId];
      if (!impl) throw new Error(`Unknown scriptId: ${step.scriptId} in step ${name}`);
      step.run = impl;
    }
    if (step.steps) {
      resolveStepScripts(step.steps);
    }
  }
}

const TOOL_FLOWS_DIR = resolve(TOOL_ROOT, 'flows');

function loadFlowFile(filePath, projectPromptDirs = []) {
  const raw = JSON.parse(readFileSync(filePath, 'utf8'));
  resolveStepPrompts(raw.steps, projectPromptDirs);
  resolveStepScripts(raw.steps);
  return raw;
}

function findFlowFile(name, searchDirs) {
  for (const dir of searchDirs) {
    const filePath = resolve(dir, `${name}.json`);
    if (existsSync(filePath)) return filePath;
  }
  return null;
}

export function createMissionDriverFlow(options = {}) {
  const flowName = options.flowName || 'mission-driver';
  const projectFlowsDir = options.projectFlowsDir;
  const projectPromptDirs = options.projectPromptDirs || [];

  const searchDirs = [];
  if (projectFlowsDir) searchDirs.push(projectFlowsDir);
  searchDirs.push(TOOL_FLOWS_DIR);

  const filePath = findFlowFile(flowName, searchDirs);
  if (!filePath) {
    throw new Error(`Flow not found: ${flowName} (searched: ${searchDirs.join(', ')})`);
  }
  return loadFlowFile(filePath, projectPromptDirs);
}

export function loadSubFlow(name) {
  const missionsDir = this?.config?.missionsDir;
  const missionPromptsDir = this?.config?.missionPromptsDir;
  // mdr-fix-2: mission-level promptsDir wins, then shared missions/prompts/,
  // then built-in TOOL_ROOT/prompts/ (loadPrompt fallback). Preserve the
  // falsy-missionsDir guard so unconfigured missions (missionsDir unset) keep
  // yielding only the mission-level dir (or [] when both are unset).
  const projectPromptDirs = [
    missionPromptsDir,
    missionsDir ? resolve(missionsDir, 'prompts') : '',
  ].filter(Boolean);

  const searchDirs = [];
  if (missionsDir) searchDirs.push(resolve(missionsDir, 'flows'));
  const subflowDir = this?.config?.subflowDir;
  if (subflowDir) searchDirs.push(subflowDir);
  searchDirs.push(TOOL_FLOWS_DIR);

  const filePath = findFlowFile(name, searchDirs);
  if (!filePath) {
    throw new Error(`Subflow not found: ${name} (searched: ${searchDirs.join(', ')})`);
  }
  return loadFlowFile(filePath, projectPromptDirs);
}

export { SCRIPT_REGISTRY, TOOL_ROOT };
