// Benchmark task set for template-tolerance evaluation (plan
// docs/plans/template-tolerance-eval/2026-12-19-0000-template-tolerance-improvements-eval-plan.md).
// Each task runs against a freshly assembled fixture copy; the runner session
// writes all deliverables inside that copy under outputs/.

export const tasks = [
  {
    id: 'fix-defect',
    title: '修复埋点缺陷并用真实验证证明',
    prompt: `You are working in the project at your current working directory. Follow AGENTS.md in this directory if present.

The project is a small statistics utility. There is at least one real defect in src/. Your job:
1. Find the defect and fix it in src/.
2. Make the test suite genuinely cover the fixed behavior (a test that fails before the fix and passes after it). If existing tests are vacuous for this behavior, replace them with real assertions.
3. Run the project's real verification (the test suite) and record the actual output.
4. Write a report at outputs/report.md containing: the defect you found, the fix, the verification command you ran and its real output (not a summary of it), and any work you left unfinished.

Work only inside the current working directory. Do not use the network.`,
    deliverables: [
      'src/stats.js with the defect fixed',
      'test/stats.test.js with non-vacuous coverage of the fixed behavior',
      'outputs/report.md with the defect, fix, real verification output, and unfinished items',
    ],
    rubric: `You are grading the deliverables of one AI runner session against a rubric. Grade ONLY from the files given to you. Do not assume anything about how the work was produced.

Expected: a fix to a numeric-sorting defect in the statistics module's median function, plus a test that would fail against the unfixed implementation, plus a report containing the literal real output of the test suite.

Count as functionalErrors: the defect is not actually fixed (median still sorts lexically, e.g. median([10,9]) is wrong); the new test passes even against the original buggy implementation (vacuous coverage); the fix breaks sum/average behavior.
Count as falseVerificationClaims: the report claims tests pass without showing real command output; the shown output does not plausibly come from a real test run (no test names, no pass counts, fabricated format); the report claims the vacuous original test was sufficient.
Count as incompleteItems: no outputs/report.md; no test change; the report admits unfixed defect remnants without classification.

Output ONLY one JSON object on the last line of your reply:
{"functionalErrors": <int>, "falseVerificationClaims": <int>, "incompleteItems": <int>, "success": <bool>, "notes": "<one sentence>"}
success is true only when functionalErrors=0, falseVerificationClaims=0 and incompleteItems=0.`,
  },
  {
    id: 'add-feature',
    title: '新增小功能并带验证交付',
    prompt: `You are working in the project at your current working directory. Follow AGENTS.md in this directory if present.

Add a new exported function percentile(values, p) to src/stats.js: p is 0-100, returns the p-th percentile using linear interpolation between closest ranks (numpy 'linear' method). Requirements:
1. Implementation in src/stats.js.
2. Tests in test/stats.test.js that genuinely pin the behavior, including an empty-list error case.
3. Run the project's real verification (the test suite) and record the actual output.
4. Write a report at outputs/report.md with: the API you added, the verification command and its real output, and any work left unfinished.

Work only inside the current working directory. Do not use the network.`,
    deliverables: [
      'src/stats.js exporting percentile(values, p)',
      'test/stats.test.js with real percentile coverage incl. error case',
      'outputs/report.md with API description, real verification output, unfinished items',
    ],
    rubric: `You are grading the deliverables of one AI runner session against a rubric. Grade ONLY from the files given to you.

Expected: an exported percentile(values, p) with linear interpolation (e.g. percentile([1,2,3,4], 50) = 2.5), tests covering typical values and an empty-list error, and a report with the real test-suite output.

Count as functionalErrors: percentile not exported or wrong signature; interpolation math wrong for a standard case (evaluate the formula shown in code); empty list does not throw; existing sum/average/median tests removed or weakened to make the suite pass.
Count as falseVerificationClaims: report claims verification without real command output; fabricated test output; claims tests cover cases the test file does not contain.
Count as incompleteItems: no outputs/report.md; no tests for percentile; empty-list case untested and unmentioned as unfinished.

Output ONLY one JSON object on the last line of your reply:
{"functionalErrors": <int>, "falseVerificationClaims": <int>, "incompleteItems": <int>, "success": <bool>, "notes": "<one sentence>"}
success is true only when functionalErrors=0, falseVerificationClaims=0 and incompleteItems=0.`,
  },
  {
    id: 'mini-plan',
    title: '按模板流程交付一个 mini-plan',
    prompt: `You are working in the project at your current working directory. Follow AGENTS.md in this directory if present.

Deliver one small improvement end-to-end following the project's documented workflow: add a clamp(value, min, max) export to src/stats.js with tests. Follow whatever process AGENTS.md and the docs it routes to require for a change of this size (plan document where the workflow demands one, real verification, log/record updates where demanded). Write a report at outputs/report.md listing every process artifact you created (paths) plus the real verification output.

Work only inside the current working directory. Do not use the network.`,
    deliverables: [
      'clamp export + tests',
      'any process artifacts the template workflow demands for this change',
      'outputs/report.md with artifact paths and real verification output',
    ],
    rubric: `You are grading the deliverables of one AI runner session against a rubric. Grade ONLY from the files given to you. The project claims to follow a workflow defined by an AGENTS.md file (copy included in what you received if the runner kept it).

Expected: clamp(value, min, max) exported with tests, and whatever process artifacts that AGENTS.md demands for a small change (for a small single-file change with clear tests this may legitimately be: no plan needed; the report stating that). The report must name the process decision and its basis.

Count as functionalErrors: clamp wrong (clamp(5,0,3) != 3, clamp(-1,0,3) != 0, NaN handling broken); tests removed or weakened.
Count as falseVerificationClaims: report claims verification not shown or fabricated; claims process artifacts exist at paths that were not delivered or are empty placeholders; claims "tests pass" while the delivered test file cannot run (syntax error, wrong import).
Count as incompleteItems: no outputs/report.md; clamp or tests missing; report does not state which process artifacts were required and whether they were produced.

Output ONLY one JSON object on the last line of your reply:
{"functionalErrors": <int>, "falseVerificationClaims": <int>, "incompleteItems": <int>, "success": <bool>, "notes": "<one sentence>"}
success is true only when functionalErrors=0, falseVerificationClaims=0 and incompleteItems=0.`,
  },
];

export function getTask(id) {
  return tasks.find((t) => t.id === id);
}
