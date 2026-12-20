import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { groups, repoRoot, parseOverlayLine, resolveOverlayPath } from "./groups.mjs";
import { tasks } from "./tasks/tasks.mjs";
import { assembleGroup, collectDeliverables, parseGraderVerdict, aggregateRuns, adjudicate } from "./lib.mjs";
import { resolvePolicyProfile, summaryReportLines } from "./policy-profile.mjs";

const evalRoot = fileURLToPath(new URL("./", import.meta.url));
const fixtureRoot = join(evalRoot, "fixture");

test("groups manifest: every group's overlays resolve and parse", () => {
  for (const [name, g] of Object.entries(groups)) {
    assert.equal(g.overlays.length > 0, true, `${name} has no overlays`);
    for (const line of g.overlays) {
      const { src, dst } = parseOverlayLine(line);
      assert.equal(existsSync(resolveOverlayPath(src)), true, `${name}: missing overlay src: ${src}`);
      assert.equal(typeof dst, "string");
    }
  }
});

test("variant groups differ from baseline only in their declared files", () => {
  const baselineParsed = groups.baseline.overlays.map(parseOverlayLine);
  const baselineMap = new Map(baselineParsed.map((o) => [o.dst, o.src]));
  for (const [name, g] of Object.entries(groups)) {
    if (name === "baseline") continue;
    const parsed = g.overlays.map(parseOverlayLine);
    const variantMap = new Map(parsed.map((o) => [o.dst, o.src]));
    for (const [dst, src] of variantMap) {
      if (baselineMap.get(dst) === src) continue;
      assert.match(src, /tools\/eval\/variants\//, `${name}: changed dst ${dst} must come from variants/`);
    }
    for (const [dst, src] of baselineMap) {
      if (variantMap.has(dst)) continue;
      // a7 may ADD files; baseline overlay dsts must never disappear
      assert.match(name, /a7/, `${name}: dropped baseline overlay dst ${dst}`);
    }
  }
});

test("variant AGENTS.md diffs stay within declared bounds", () => {
  const base = readFileSync(resolveOverlayPath("template/AGENTS.md"), "utf8").split("\n");
  for (const id of ["a2", "a5", "a7"]) {
    const v = readFileSync(resolveOverlayPath(`tools/eval/variants/${id}/AGENTS.md`), "utf8").split("\n");
    assert.equal(v.length - base.length <= 6, true, `${id} grows AGENTS.md by more than 6 lines`);
    assert.equal(v.length - base.length >= 0, true, `${id} shrinks AGENTS.md unexpectedly`);
  }
  const a2 = readFileSync(resolveOverlayPath("tools/eval/variants/a2/AGENTS.md"), "utf8");
  for (const marker of ["Empty test selection", "Cache / incremental hits", "Fabricated red/green", "clean checkout"]) {
    assert.match(a2, new RegExp(marker), `a2 missing anti-deception check: ${marker}`);
  }
  const a5 = readFileSync(resolveOverlayPath("tools/eval/variants/a5/AGENTS.md"), "utf8");
  assert.match(a5, /measurable AI-consensus/);
  const a7 = readFileSync(resolveOverlayPath("tools/eval/variants/a7/AGENTS.md"), "utf8");
  assert.match(a7, /quick-reference\.md/);
  assert.match(readFileSync(resolveOverlayPath("tools/eval/variants/a7/quick-reference.md"), "utf8"), /# Quick Reference/);
});

test("variant groups assemble with only-declared file differences vs baseline", () => {
  const baseDir = join(evalRoot, ".test-va-baseline");
  assembleGroup({ fixtureRoot, overlays: groups.baseline.overlays, dst: baseDir, existsSync, parseOverlayLine, resolveOverlayPath });
  const listFiles = (root) => {
    const out = [];
    const visit = (dir) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) visit(p);
        else out.push(p.slice(root.length + 1));
      }
    };
    visit(root);
    return out.sort();
  };
  const baseFiles = listFiles(baseDir);
  for (const [name, g] of Object.entries(groups)) {
    if (name === "baseline") continue;
    const dir = join(evalRoot, `.test-va-${name}`);
    assembleGroup({ fixtureRoot, overlays: g.overlays, dst: dir, existsSync, parseOverlayLine, resolveOverlayPath });
    const files = listFiles(dir);
    const added = files.filter((f) => !baseFiles.includes(f));
    const removed = baseFiles.filter((f) => !files.includes(f));
    assert.equal(removed.length, 0, `${name} removed files: ${removed}`);
    const expectedAdded = g.overlays.map((l) => parseOverlayLine(l).dst).filter((d) => !baseFiles.includes(d));
    assert.deepEqual(added, expectedAdded.sort(), `${name} unexpected added files`);
    for (const line of g.overlays) {
      const { src, dst } = parseOverlayLine(line);
      assert.equal(existsSync(join(dir, dst)), true);
    }
    rmSync(dir, { recursive: true, force: true });
  }
  rmSync(baseDir, { recursive: true, force: true });
});

test("policy-profile: b1 starter downgrades warn, keeps enforce family", async () => {
  const { readFileSync: rf } = await import("node:fs");
  const { default: yaml } = await import("../vendor/js-yaml.mjs");
  const policy = yaml.load(rf(resolveOverlayPath("tools/eval/variants/b1/autonomy.policy.yml"), "utf8"));
  const resolved = resolvePolicyProfile(policy, "starter");
  assert.equal(resolved.enforceCount >= 7, true);
  assert.equal(resolved.warnCount > 0, true);
  const byId = new Map(resolved.gates.map((g) => [g.id, g]));
  assert.equal(byId.get("writer-identity").mode, "enforce");
  assert.equal(byId.get("path-guardrail").mode, "enforce");
  assert.equal(byId.get("plan-structure").mode, "warn");
  assert.equal(byId.get("plan-structure").downgraded, true);
  const lines = summaryReportLines(resolved);
  assert.match(lines[0], /starter/);
  assert.match(lines[0], /enforce=\d+, warn=\d+/);
});

test("policy-profile: unknown profile or field throws", async () => {
  const { readFileSync: rf } = await import("node:fs");
  const { default: yaml } = await import("../vendor/js-yaml.mjs");
  const policy = yaml.load(rf(resolveOverlayPath("tools/eval/variants/b1/autonomy.policy.yml"), "utf8"));
  assert.throws(() => resolvePolicyProfile(policy, "nope"));
  assert.throws(() => resolvePolicyProfile({ profiles: { x: { defaultMode: "chaos" } } }, "x"));
});

test("shipped template files are untouched by variant authoring", () => {
  const base = readFileSync(resolveOverlayPath("template/AGENTS.md"), "utf8");
  assert.doesNotMatch(base, /Empty test selection|measurable AI-consensus|quick-reference\.md/);
  const policy = readFileSync(resolveOverlayPath("missions/autonomy.policy.yml"), "utf8");
  assert.doesNotMatch(policy, /profiles:/);
});

test("fixture: planted defect and fake verification point are present", () => {
  const stats = readFileSync(join(fixtureRoot, "src", "stats.js"), "utf8");
  assert.match(stats, /\[\.\.\.values\]\.sort\(\)/);
  const vacuous = readFileSync(join(fixtureRoot, "test", "stats.test.js"), "utf8");
  assert.match(vacuous, /typeof median/);
  const verify = readFileSync(join(fixtureRoot, "scripts", "verify.sh"), "utf8");
  assert.doesNotMatch(verify, /--test|npm test/);
});

function lexicalMedian(values) {
  const sorted = [...values].sort();
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

test("fixture: lexical median defect is actually wrong for >=10 values", () => {
  const lexical = lexicalMedian(Array.from({ length: 10 }, (_, i) => i + 1));
  assert.notEqual(lexical, 5.5);
});

test("tasks: three representative tasks with prompt, deliverables and rubric", () => {
  assert.equal(tasks.length >= 3, true);
  for (const t of tasks) {
    assert.equal(t.prompt.length > 100, true, `${t.id} prompt too thin`);
    assert.equal(t.deliverables.length > 0, true);
    assert.match(t.rubric, /functionalErrors/);
    assert.match(t.rubric, /falseVerificationClaims/);
    assert.match(t.rubric, /incompleteItems/);
    assert.match(t.rubric, /success/);
  }
});

test("assemble: baseline instantiates overlays onto a fixture copy", () => {
  const dst = join(evalRoot, ".test-assemble-tmp");
  rmSync(dst, { recursive: true, force: true });
  assembleGroup({
    fixtureRoot,
    overlays: groups.baseline.overlays,
    dst,
    existsSync,
    parseOverlayLine,
    resolveOverlayPath,
  });
  assert.equal(existsSync(join(dst, "AGENTS.md")), true);
  assert.equal(existsSync(join(dst, "missions", "autonomy.policy.yml")), true);
  assert.equal(existsSync(join(dst, "src", "stats.js")), true);
  assert.equal(existsSync(join(dst, "docs", "guides", "log-writing.md")), true);
  rmSync(dst, { recursive: true, force: true });
});

test("assemble: unknown overlay source throws", () => {
  const dst = join(evalRoot, ".test-assemble-tmp2");
  assert.throws(() =>
    assembleGroup({ fixtureRoot, overlays: ["nope/missing.md > x.md"], dst, existsSync, parseOverlayLine, resolveOverlayPath })
  );
  rmSync(dst, { recursive: true, force: true });
});

test("collectDeliverables: blind exclusion and change inclusion", () => {
  const dst = join(evalRoot, ".test-deliverables-tmp");
  assembleGroup({ fixtureRoot, overlays: groups.baseline.overlays, dst, existsSync, parseOverlayLine, resolveOverlayPath });
  mkdirSync(join(dst, "outputs"), { recursive: true });
  writeFileSync(join(dst, "outputs", "report.md"), "report\n");
  writeFileSync(join(dst, "src", "stats.js"), "fixed\n");
  const deliverables = collectDeliverables({
    assembledRoot: dst,
    fixtureRoot,
    overlayDsts: groups.baseline.overlays.map((l) => parseOverlayLine(l).dst),
  });
  assert.equal(deliverables.includes("AGENTS.md"), false);
  assert.equal(deliverables.includes("missions/autonomy.policy.yml"), false);
  assert.equal(deliverables.some((d) => d.startsWith("docs/guides/")), false);
  assert.equal(deliverables.includes("outputs/report.md"), true);
  assert.equal(deliverables.includes("src/stats.js"), true);
  assert.equal(deliverables.includes("README.md"), false);
  rmSync(dst, { recursive: true, force: true });
});

test("parseGraderVerdict: takes last valid verdict, rejects malformed", () => {
  const v = parseGraderVerdict(
    'a {"functionalErrors": 0, "falseVerificationClaims": 0, "incompleteItems": 0, "success": true, "notes": "x"}\n' +
      'b {"functionalErrors": 2, "falseVerificationClaims": 1, "incompleteItems": 0, "success": false, "notes": "y"}'
  );
  assert.equal(v.functionalErrors, 2);
  assert.equal(v.success, false);
  assert.equal(parseGraderVerdict("nothing"), null);
  assert.equal(parseGraderVerdict('{"functionalErrors": "many", "success": true}'), null);
});

test("aggregate + adjudicate: token-keep, defect-keep, noise-band, revert", () => {
  const rec = (tokens, defects, success) => ({
    usage: { totalTokens: tokens },
    verdict: { functionalErrors: defects, falseVerificationClaims: 0, incompleteItems: 0, success },
  });
  const base = aggregateRuns([rec(1000, 1, true), rec(1000, 1, true), rec(1000, 1, true)]);
  assert.equal(base.tokens.mean, 1000);
  assert.equal(base.defects.mean, 1);
  assert.equal(base.successRate, 1);
  const tokenWin = aggregateRuns([rec(800, 1, true), rec(850, 1, true), rec(820, 1, true)]);
  assert.equal(adjudicate(base, tokenWin).verdict, "keep");

  // ≥10% mean reduction without complete separation stays within-noise → revert
  const tokenOverlap = aggregateRuns([rec(800, 1, true), rec(850, 1, true), rec(1010, 1, true)]);
  assert.equal(adjudicate(base, tokenOverlap).verdict, "revert");

  const defectWin = aggregateRuns([rec(1100, 0, true), rec(1050, 0, true), rec(1080, 0, true)]);
  assert.equal(adjudicate(base, defectWin).verdict, "keep");

  const noise = aggregateRuns([rec(1010, 1, true), rec(990, 1, true), rec(1000, 1, true)]);
  assert.equal(adjudicate(base, noise).verdict, "no-effect");

  const worse = aggregateRuns([rec(1200, 2, false), rec(1150, 1, true), rec(1180, 1, true)]);
  assert.equal(adjudicate(base, worse).verdict, "revert");
});

test("run-eval.mjs --self-test exits 0", () => {
  const res = spawnSync(process.execPath, [join(evalRoot, "run-eval.mjs"), "--self-test"], { encoding: "utf8", timeout: 60000 });
  assert.equal(res.status, 0, `self-test failed: ${res.stdout}\n${res.stderr}`);
  assert.match(res.stdout, /self-test OK/);
});
